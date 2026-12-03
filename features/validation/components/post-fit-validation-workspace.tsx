"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  X,
} from "lucide-react";
import {
  Badge,
  type BadgeVariant,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  SkeletonTableRows,
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
  useToast,
} from "@/components/ui";
import { PageHeader } from "@/components/navigation/page-header";
import { CampaignSubnav } from "@/features/campaigns/components/campaign-subnav";
import type {
  PostFitValidationResultDetail,
  PostFitValidationResultSummary,
  PostFitValidationStatusData,
} from "@/features/validation/server/post-fit-validation-service";
import { cn } from "@/lib/cn";
import type {
  DomainMatchCheckResult,
  PersonalEmailCheckResult,
  PostFitOverallStatus,
  PostFitValidationJobStatus,
} from "@/types";

type FilterOption =
  "ALL" | "PASSED" | "PERSONAL_EMAIL" | "DOMAIN_MISMATCH" | "UNVERIFIABLE" | "FAILED";

const FILTER_OPTIONS: Array<{ value: FilterOption; label: string }> = [
  { value: "ALL", label: "All Eligible Leads" },
  { value: "PASSED", label: "Passed" },
  { value: "PERSONAL_EMAIL", label: "Personal Email" },
  { value: "DOMAIN_MISMATCH", label: "Domain Mismatch" },
  { value: "UNVERIFIABLE", label: "Unverifiable" },
  { value: "FAILED", label: "Failed" },
];

function getJobStatusBadge(status: PostFitValidationJobStatus): {
  label: string;
  variant: BadgeVariant;
} {
  switch (status) {
    case "PENDING":
      return { label: "Queued", variant: "neutral" };
    case "RUNNING":
      return { label: "Running", variant: "info" };
    case "PAUSED":
      return { label: "Paused", variant: "warning" };
    case "COMPLETED":
      return { label: "Completed", variant: "success" };
    case "COMPLETED_WITH_ERRORS":
      return { label: "Completed with Errors", variant: "warning" };
    case "CANCELLED":
      return { label: "Cancelled", variant: "neutral" };
    case "FAILED":
      return { label: "Failed", variant: "danger" };
  }
}

function getOverallStatusBadge(status: PostFitOverallStatus | null): {
  label: string;
  variant: BadgeVariant;
} {
  switch (status) {
    case "PASSED":
      return { label: "Passed", variant: "success" };
    case "REJECTED":
      return { label: "Rejected", variant: "danger" };
    case "UNVERIFIABLE":
      return { label: "Unverifiable", variant: "warning" };
    default:
      return { label: "Pending", variant: "neutral" };
  }
}

function getPersonalEmailBadge(result: PersonalEmailCheckResult | null): {
  label: string;
  variant: BadgeVariant;
} {
  switch (result) {
    case "CORPORATE_EMAIL":
      return { label: "Corporate", variant: "success" };
    case "PERSONAL_DOMAIN_EXCEPTION":
      return { label: "Provider Match", variant: "clay" };
    case "PERSONAL_EMAIL_REJECTED":
      return { label: "Personal Email", variant: "danger" };
    case "INVALID_EMAIL":
      return { label: "Invalid Syntax", variant: "danger" };
    default:
      return { label: "Pending", variant: "neutral" };
  }
}

function getDomainMatchBadge(result: DomainMatchCheckResult | null): {
  label: string;
  variant: BadgeVariant;
} {
  switch (result) {
    case "EXACT_MATCH":
      return { label: "Exact Match", variant: "success" };
    case "SUBDOMAIN_MATCH":
      return { label: "Subdomain", variant: "success" };
    case "CROSS_TLD_MATCH":
      return { label: "Cross-TLD Match", variant: "clay" };
    case "MISMATCH":
      return { label: "Mismatch", variant: "danger" };
    case "UNVERIFIABLE":
      return { label: "Unverifiable", variant: "warning" };
    default:
      return { label: "Pending", variant: "neutral" };
  }
}

export function PostFitValidationWorkspace({
  initialStatus,
  initialResults = [],
  initialPagination,
  initialDetail = null,
}: {
  initialStatus: PostFitValidationStatusData;
  initialResults?: PostFitValidationResultSummary[];
  initialPagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  initialDetail?: PostFitValidationResultDetail | null;
}) {
  const router = useRouter();
  const { pushToast } = useToast();

  const [statusData, setStatusData] = React.useState<PostFitValidationStatusData>(initialStatus);
  const [filter, setFilter] = React.useState<FilterOption>("ALL");
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [resultsLoading, setResultsLoading] = React.useState(
    Boolean(initialStatus.job?.id) && initialResults.length === 0
  );
  const [results, setResults] = React.useState<PostFitValidationResultSummary[]>(initialResults);
  const [pagination, setPagination] = React.useState(
    initialPagination ?? {
      page: 1,
      pageSize: 20,
      total: initialResults.length,
      totalPages: 1,
    }
  );

  const [selectedDetail, setSelectedDetail] = React.useState<PostFitValidationResultDetail | null>(
    initialDetail
  );
  const [detailLoading, setDetailLoading] = React.useState(false);

  const [processingLoop, setProcessingLoop] = React.useState(false);
  const [actionBusy, setActionBusy] = React.useState(false);
  const [errorBanner, setErrorBanner] = React.useState<string | null>(null);
  const stopLoopRef = React.useRef(false);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const activeJobId = statusData.job?.id;
  const skippedInitialFetchRef = React.useRef(initialResults.length > 0);

  React.useEffect(() => {
    let active = true;

    async function loadResults() {
      if (!activeJobId) {
        setResults([]);
        setPagination({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
        setResultsLoading(false);
        return;
      }

      if (
        skippedInitialFetchRef.current &&
        page === 1 &&
        filter === "ALL" &&
        debouncedSearch === "" &&
        refreshTick === 0
      ) {
        skippedInitialFetchRef.current = false;
        setResultsLoading(false);
        return;
      }

      setResultsLoading(true);
      try {
        const params = new URLSearchParams({
          jobId: activeJobId,
          filter,
          page: String(page),
          pageSize: "20",
        });
        if (debouncedSearch) {
          params.set("search", debouncedSearch);
        }

        const res = await fetch(
          `/api/campaigns/${statusData.campaignId}/validation/results?${params.toString()}`,
          { cache: "no-store" }
        );
        const payload = (await res.json()) as {
          ok: boolean;
          data?: {
            items: PostFitValidationResultSummary[];
            pagination: typeof pagination;
          };
          error?: { message: string };
        };

        if (!active) return;

        if (!res.ok || !payload.ok || !payload.data) {
          setErrorBanner(payload.error?.message ?? "Failed to load validation results.");
          setResultsLoading(false);
          return;
        }

        setResults(payload.data.items);
        setPagination(payload.data.pagination);
        setResultsLoading(false);
      } catch {
        if (!active) return;
        setResultsLoading(false);
      }
    }

    void loadResults();
    return () => {
      active = false;
    };
  }, [statusData.campaignId, activeJobId, filter, page, debouncedSearch, refreshTick]);

  const runChunkLoop = React.useCallback(
    async (jobId: string) => {
      stopLoopRef.current = false;
      setProcessingLoop(true);

      try {
        while (!stopLoopRef.current) {
          const res = await fetch(`/api/campaigns/${statusData.campaignId}/validation/process`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jobId }),
          });

          const payload = (await res.json()) as {
            ok: boolean;
            data?: PostFitValidationStatusData;
            error?: { message: string };
          };

          if (!res.ok || !payload.ok || !payload.data) {
            setErrorBanner(payload.error?.message ?? "Post-fit validation batch failed.");
            break;
          }

          setStatusData(payload.data);
          setRefreshTick((t) => t + 1);

          const nextJob = payload.data.job;
          if (
            !nextJob ||
            nextJob.status === "COMPLETED" ||
            nextJob.status === "COMPLETED_WITH_ERRORS" ||
            nextJob.status === "CANCELLED" ||
            nextJob.status === "PAUSED" ||
            nextJob.status === "FAILED" ||
            nextJob.breakdown.PENDING === 0
          ) {
            if (nextJob?.status === "COMPLETED") {
              pushToast({
                variant: "success",
                title: "Post-fit checks complete",
                description: `${nextJob.passedCount} passed all checks out of ${nextJob.processedLeads} qualified leads.`,
              });
            } else if (nextJob?.status === "COMPLETED_WITH_ERRORS") {
              pushToast({
                variant: "warning",
                title: "Post-fit checks finished with errors",
                description: `${nextJob.failedCount} failed record checks require retry.`,
              });
            }
            break;
          }
        }
      } catch {
        setErrorBanner("Network error while processing post-fit validation batch.");
      } finally {
        setProcessingLoop(false);
        router.refresh();
      }
    },
    [statusData.campaignId, pushToast, router]
  );

  async function handleStartJob() {
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/validation/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: PostFitValidationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to start post-fit validation.");
        setActionBusy(false);
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while starting post-fit validation.");
      setActionBusy(false);
    }
  }

  async function handlePauseJob() {
    if (!statusData.job) return;
    stopLoopRef.current = true;
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/validation/pause`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: statusData.job.id }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: PostFitValidationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Unable to pause post-fit validation.");
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
    } catch {
      setErrorBanner("Network error while pausing post-fit validation.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleResumeJob() {
    if (!statusData.job) return;
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/validation/resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: statusData.job.id }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: PostFitValidationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to resume post-fit validation.");
        setActionBusy(false);
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while resuming post-fit validation.");
      setActionBusy(false);
    }
  }

  async function handleCancelJob() {
    if (!statusData.job) return;
    stopLoopRef.current = true;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/validation/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: statusData.job.id }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: PostFitValidationStatusData;
        error?: { message: string };
      };
      if (res.ok && payload.ok && payload.data) {
        setStatusData(payload.data);
        setRefreshTick((t) => t + 1);
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRetryFailed() {
    if (!statusData.job) return;
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/validation/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: statusData.job.id }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: PostFitValidationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to retry failed validations.");
        setActionBusy(false);
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while retrying failed validations.");
      setActionBusy(false);
    }
  }

  async function openDetail(resultId: string) {
    setDetailLoading(true);
    try {
      const res = await fetch(
        `/api/campaigns/${statusData.campaignId}/validation/results/${resultId}`,
        { cache: "no-store" }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: { result: PostFitValidationResultDetail };
      };
      if (res.ok && payload.ok && payload.data) {
        setSelectedDetail(payload.data.result);
      }
    } finally {
      setDetailLoading(false);
    }
  }

  const prereq = statusData.prerequisites;
  const allPrereqsReady =
    prereq.companyFitCompleted && prereq.titleFitCompleted && prereq.hasEligibleLeads;

  const job = statusData.job;
  const progressPct =
    job && job.totalEligibleLeads > 0
      ? Math.round((job.processedLeads / job.totalEligibleLeads) * 100)
      : 0;

  const canStartNew =
    allPrereqsReady &&
    !processingLoop &&
    !actionBusy &&
    (!job ||
      job.status === "COMPLETED" ||
      job.status === "COMPLETED_WITH_ERRORS" ||
      job.status === "CANCELLED" ||
      job.status === "FAILED");

  const canResume =
    Boolean(job) &&
    !processingLoop &&
    !actionBusy &&
    (job?.status === "PENDING" || job?.status === "PAUSED" || job?.status === "RUNNING") &&
    (job?.breakdown.PENDING ?? 0) > 0;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link
          href={`/campaigns/${statusData.campaignId}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Campaign Overview
        </Link>

        <PageHeader
          eyebrow={statusData.campaignName}
          title="Post-Fit Checks & Lead Cleaning"
          description="Verify corporate email domains, match company domains, and standardize contact and company names for qualified accounts and decision-makers."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {canResume && job && (
                <Button size="sm" onClick={handleResumeJob}>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Resume ({job.breakdown.PENDING} left)
                </Button>
              )}
              {processingLoop && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={actionBusy}
                    onClick={handlePauseJob}
                  >
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    {job?.pauseRequested ? "Pausing..." : "Pause"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={actionBusy}
                    onClick={handleCancelJob}
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel Job
                  </Button>
                </>
              )}
              {job && job.failedCount > 0 && !processingLoop && (
                <Button
                  variant="outline"
                  size="sm"
                  loading={actionBusy}
                  onClick={handleRetryFailed}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry Failed ({job.failedCount})
                </Button>
              )}
              <Button
                size="sm"
                loading={actionBusy || processingLoop}
                disabled={!canStartNew}
                onClick={handleStartJob}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {job ? "Run New Post-Fit Checks" : "Start Post-Fit Checks"}
              </Button>
            </div>
          }
        />

        <CampaignSubnav campaignId={statusData.campaignId} activeTab="post_fit_validation" />
      </div>

      {/* A. Prerequisites Card */}
      <Card>
        <CardHeader>
          <CardTitle>Post-Fit Eligibility & Qualification Runs</CardTitle>
          <CardDescription>
            Deterministic email, domain, and name cleaning runs exclusively over leads that passed
            both Company Fit (Strong or Potential Fit) and Title Fit (FIT) in the same campaign
            pipeline.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href={`/campaigns/${statusData.campaignId}/qualification/company`}
              className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs hover:bg-[var(--bg-subtle)]"
            >
              <span>Company Fit</span>
              <Badge variant={prereq.companyFitCompleted ? "success" : "warning"}>
                {prereq.companyFitCompleted ? "Completed" : "Required"}
              </Badge>
            </Link>
            <Link
              href={`/campaigns/${statusData.campaignId}/qualification/title`}
              className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs hover:bg-[var(--bg-subtle)]"
            >
              <span>Title Fit</span>
              <Badge variant={prereq.titleFitCompleted ? "success" : "warning"}>
                {prereq.titleFitCompleted ? "Completed" : "Required"}
              </Badge>
            </Link>
            <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
              <span>Approved Runs Locked</span>
              <Badge variant="neutral">
                Co v{prereq.companyPromptVersionNumber ?? "—"} · Title v
                {prereq.titlePromptVersionNumber ?? "—"}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
              <span>Eligible Leads ({prereq.eligibleLeadsCount})</span>
              <Badge variant={prereq.hasEligibleLeads ? "success" : "warning"}>
                {prereq.hasEligibleLeads ? "Ready" : "None Eligible"}
              </Badge>
            </div>
          </div>

          {(prereq.excludedByCompanyFitCount > 0 || prereq.excludedByTitleFitCount > 0) && (
            <p className="text-xs text-[var(--ink-muted)]">
              Excluded prior to post-fit checks: {prereq.excludedByCompanyFitCount} compan
              {prereq.excludedByCompanyFitCount === 1 ? "y" : "ies"} outside Strong/Potential Fit ·{" "}
              {prereq.excludedByTitleFitCount} lead
              {prereq.excludedByTitleFitCount === 1 ? "" : "s"} without FIT Title classification.
            </p>
          )}
        </CardContent>
      </Card>

      {errorBanner && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* C. Summary Metrics */}
      {job && (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>Validation & Cleaning Overview</CardTitle>
                <Badge variant={getJobStatusBadge(job.status).variant} dot>
                  {getJobStatusBadge(job.status).label}
                </Badge>
              </div>
              <CardDescription>
                Deterministic pipeline · Batch #{job.currentBatch} · Checkpoint #
                {job.lastCompletedCheckpoint}
              </CardDescription>
            </div>
            <span className="font-mono text-xs text-[var(--ink-muted)]">
              {job.processedLeads} / {job.totalEligibleLeads} leads ({progressPct}%)
            </span>
          </CardHeader>
          <CardContent className="space-y-4 p-0">
            <div className="px-6 pt-4">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                <div
                  className="h-full bg-[var(--accent-primary)] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {job.errorSummary && (
                <p className="mt-2 text-xs text-[var(--status-warning)]">{job.errorSummary}</p>
              )}
            </div>

            <div className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] sm:grid-cols-4 lg:grid-cols-7 lg:divide-x lg:divide-y-0">
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--ink-muted)]">Total Eligible</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {job.totalEligibleLeads}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--ink-muted)]">Processed</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {job.processedLeads}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-success)]">Passed All Checks</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-success)]">
                  {job.passedCount}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-danger)]">Personal Email</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-danger)]">
                  {job.rejectedPersonalEmailCount}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-danger)]">Domain Mismatch</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-danger)]">
                  {job.rejectedDomainMismatchCount}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-warning)]">Unverifiable Domain</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-warning)]">
                  {job.unverifiableCount}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--ink-muted)]">Failed</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {job.failedCount}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* E & D. Filters + Results Table */}
      <section aria-label="Post-fit validation results" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Validation filters"
          >
            {FILTER_OPTIONS.map((opt) => {
              const active = filter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setFilter(opt.value);
                    setPage(1);
                  }}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] text-[var(--accent-primary-hover)]"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-subtle)]"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search email, domain, contact, or company..."
              aria-label="Search post-fit validation results"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Original Name</TableHead>
              <TableHead>Cleaned Name</TableHead>
              <TableHead>Original Company</TableHead>
              <TableHead>Cleaned Company</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Email Domain</TableHead>
              <TableHead>Personal Email</TableHead>
              <TableHead>Domain Match</TableHead>
              <TableHead>Overall Status</TableHead>
              <TableHead>Rejection Reason</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {resultsLoading ? (
              <SkeletonTableRows rows={5} columns={10} />
            ) : results.length === 0 ? (
              <TableEmpty
                colSpan={10}
                icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
                title={
                  job ? "No matching validation rows" : "No post-fit validation run started yet"
                }
                description={
                  job
                    ? "Adjust your filter or search query to inspect other leads."
                    : "Complete Company Fit and Title Fit above, then click Start Post-Fit Checks to clean names and verify email domains."
                }
                action={
                  canStartNew ? (
                    <Button size="sm" onClick={handleStartJob}>
                      Start Post-Fit Checks
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              results.map((item) => {
                const personalBadge = getPersonalEmailBadge(item.personalEmailResult);
                const domainBadge = getDomainMatchBadge(item.domainMatchResult);
                const overallBadge = getOverallStatusBadge(item.overallStatus);
                const isSelected = selectedDetail?.id === item.id;

                return (
                  <TableRow
                    key={item.id}
                    onClick={() => openDetail(item.id)}
                    className={cn(
                      "cursor-pointer",
                      isSelected && "bg-[var(--accent-primary-soft)]/30"
                    )}
                  >
                    <TableCell className="text-xs text-[var(--ink-secondary)]">
                      {item.originalPersonName ?? "—"}
                    </TableCell>
                    <TableCell className="font-medium text-xs text-[var(--ink-primary)]">
                      {item.cleanedPersonName ?? "—"}
                    </TableCell>
                    <TableCell className="text-xs text-[var(--ink-secondary)]">
                      {item.originalCompanyName ?? "—"}
                    </TableCell>
                    <TableCell className="font-medium text-xs text-[var(--ink-primary)]">
                      {item.cleanedCompanyName ?? "—"}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[var(--ink-secondary)]">
                      {item.originalEmail}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[var(--ink-muted)]">
                      {item.emailDomain ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={personalBadge.variant}>{personalBadge.label}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={domainBadge.variant}>{domainBadge.label}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={overallBadge.variant} dot>
                        {item.status === "FAILED" ? "Failed" : overallBadge.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {item.errorMessage ?? item.rejectionReason ?? "—"}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        {pagination.total > 0 && (
          <div className="flex flex-col gap-2 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center sm:justify-between">
            <p className="font-mono">
              Showing {(pagination.page - 1) * pagination.pageSize + 1}–
              {Math.min(pagination.page * pagination.pageSize, pagination.total)} of{" "}
              {pagination.total.toLocaleString()} leads
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page <= 1 || resultsLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </Button>
              <span className="font-mono text-xs text-[var(--ink-secondary)]">
                Page {pagination.page} / {pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.totalPages || resultsLoading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* F. Detail Drawer */}
      {(detailLoading || selectedDetail) && (
        <Card aria-label="Selected post-fit validation detail">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>
                  {detailLoading
                    ? "Loading Validation Detail..."
                    : (selectedDetail?.cleanedPersonName ??
                      selectedDetail?.originalPersonName ??
                      selectedDetail?.originalEmail)}
                </CardTitle>
                {selectedDetail?.overallStatus && (
                  <Badge variant={getOverallStatusBadge(selectedDetail.overallStatus).variant} dot>
                    {getOverallStatusBadge(selectedDetail.overallStatus).label}
                  </Badge>
                )}
                {selectedDetail?.rejectionReason && (
                  <Badge variant="neutral" className="font-mono">
                    {selectedDetail.rejectionReason}
                  </Badge>
                )}
              </div>
              {selectedDetail && (
                <CardDescription>
                  Original email preserved:{" "}
                  <span className="font-mono">{selectedDetail.originalEmail}</span>
                </CardDescription>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedDetail(null)}
              aria-label="Close detail panel"
              className="rounded p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </CardHeader>

          {selectedDetail && !detailLoading && (
            <CardContent className="space-y-6 text-xs">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">Person Name Cleaning</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-[var(--ink-muted)]">Original Imported Name</p>
                      <p className="mt-0.5 font-medium text-[var(--ink-secondary)]">
                        {selectedDetail.originalPersonName ?? "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--ink-muted)]">Cleaned Name</p>
                      <p className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                        {selectedDetail.cleanedPersonName ?? "—"}
                      </p>
                    </div>
                  </div>
                  {selectedDetail.personNameCleanNotes && (
                    <p className="text-[var(--ink-muted)]">{selectedDetail.personNameCleanNotes}</p>
                  )}
                </div>

                <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">Company Name Cleaning</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-[var(--ink-muted)]">Original Imported Company</p>
                      <p className="mt-0.5 font-medium text-[var(--ink-secondary)]">
                        {selectedDetail.originalCompanyName ?? "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--ink-muted)]">Cleaned Company Name</p>
                      <p className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                        {selectedDetail.cleanedCompanyName ?? "—"}
                      </p>
                    </div>
                  </div>
                  {selectedDetail.companyNameCleanNotes && (
                    <p className="text-[var(--ink-muted)]">
                      {selectedDetail.companyNameCleanNotes}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Email & Domain Verification Breakdown
                  </p>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={getPersonalEmailBadge(selectedDetail.personalEmailResult).variant}
                    >
                      {getPersonalEmailBadge(selectedDetail.personalEmailResult).label}
                    </Badge>
                    <Badge variant={getDomainMatchBadge(selectedDetail.domainMatchResult).variant}>
                      {getDomainMatchBadge(selectedDetail.domainMatchResult).label}
                    </Badge>
                  </div>
                </div>
                <div className="grid gap-3 pt-1 sm:grid-cols-3">
                  <div>
                    <p className="text-[var(--ink-muted)]">Parsed Email Domain</p>
                    <p className="mt-0.5 font-mono text-[var(--ink-primary)]">
                      {selectedDetail.emailDomain ?? "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--ink-muted)]">Original Company Domain</p>
                    <p className="mt-0.5 font-mono text-[var(--ink-secondary)]">
                      {selectedDetail.originalCompanyDomain ?? "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--ink-muted)]">Normalized Company Domain</p>
                    <p className="mt-0.5 font-mono text-[var(--ink-primary)]">
                      {selectedDetail.normalizedCompanyDomain ?? "Unverifiable / Missing"}
                    </p>
                  </div>
                </div>
                {selectedDetail.domainMatchExplanation && (
                  <p className="pt-1 text-[var(--ink-secondary)]">
                    {selectedDetail.domainMatchExplanation}
                  </p>
                )}
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Upstream Company Qualification
                  </p>
                  <p className="text-[var(--ink-secondary)]">
                    Status: {selectedDetail.companyQualification.fitStatus ?? "—"} · Score:{" "}
                    {selectedDetail.companyQualification.score !== null
                      ? `${selectedDetail.companyQualification.score}/100`
                      : "Not Scored"}
                  </p>
                  {selectedDetail.companyQualification.verdict && (
                    <p className="text-[var(--ink-muted)]">
                      {selectedDetail.companyQualification.verdict}
                    </p>
                  )}
                  <Link
                    href={`/campaigns/${statusData.campaignId}/qualification/company`}
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    Inspect Company Fit
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>

                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Upstream Title Qualification
                  </p>
                  <p className="text-[var(--ink-secondary)]">
                    Classification: {selectedDetail.titleQualification.classification ?? "—"} ·{" "}
                    {selectedDetail.titleQualification.evaluatedTitle}
                  </p>
                  {selectedDetail.titleQualification.matchedDecisionMakerCategory && (
                    <p className="text-[var(--ink-muted)]">
                      Persona: {selectedDetail.titleQualification.matchedDecisionMakerCategory}
                    </p>
                  )}
                  <Link
                    href={`/campaigns/${statusData.campaignId}/qualification/title`}
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    Inspect Title Fit
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
