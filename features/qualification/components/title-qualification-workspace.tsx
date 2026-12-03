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
  Square,
  UserCheck,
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
  TitleQualificationResultDetail,
  TitleQualificationResultSummary,
  TitleQualificationStatusData,
} from "@/features/qualification/server/title-qualification-service";
import { cn } from "@/lib/cn";
import type {
  CompanyFitStatus,
  TitleFitClassification,
  TitleQualificationItemStatus,
  TitleQualificationJobStatus,
} from "@/types";

type FilterOption = "ALL" | "FIT" | "NO_FIT" | "FAILED";

const FILTER_OPTIONS: Array<{ value: FilterOption; label: string }> = [
  { value: "ALL", label: "All Eligible Leads" },
  { value: "FIT", label: "Fit" },
  { value: "NO_FIT", label: "No Fit" },
  { value: "FAILED", label: "Failed" },
];

function getJobStatusBadge(status: TitleQualificationJobStatus): {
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

function getClassificationBadge(classification: TitleFitClassification | null): {
  label: string;
  variant: BadgeVariant;
} {
  switch (classification) {
    case "FIT":
      return { label: "FIT", variant: "success" };
    case "NO_FIT":
      return { label: "NO FIT", variant: "danger" };
    default:
      return { label: "Pending", variant: "neutral" };
  }
}

function getCompanyFitBadge(fitStatus: CompanyFitStatus | null): {
  label: string;
  variant: BadgeVariant;
} {
  switch (fitStatus) {
    case "STRONG_FIT":
      return { label: "Strong Fit", variant: "success" };
    case "POTENTIAL_FIT":
      return { label: "Potential Fit", variant: "clay" };
    case "POOR_FIT":
      return { label: "Poor Fit", variant: "danger" };
    case "INSUFFICIENT_INFORMATION":
      return { label: "Insufficient Info", variant: "warning" };
    default:
      return { label: "Unknown", variant: "neutral" };
  }
}

function getItemStatusBadge(status: TitleQualificationItemStatus): {
  label: string;
  variant: BadgeVariant;
} {
  switch (status) {
    case "PENDING":
      return { label: "Pending", variant: "neutral" };
    case "PROCESSING":
      return { label: "Processing", variant: "info" };
    case "COMPLETED":
      return { label: "Evaluated", variant: "success" };
    case "FAILED":
      return { label: "Failed", variant: "danger" };
  }
}

function formatContactName(contact: TitleQualificationResultSummary["contact"]): string {
  if (contact.fullName && contact.fullName.trim().length > 0) {
    return contact.fullName.trim();
  }
  const combined = [contact.firstName, contact.lastName].filter(Boolean).join(" ").trim();
  return combined.length > 0 ? combined : "Unnamed Contact";
}

export function TitleQualificationWorkspace({
  initialStatus,
  geminiConfigured,
  initialResults = [],
  initialPagination,
  initialDetail = null,
}: {
  initialStatus: TitleQualificationStatusData;
  geminiConfigured: boolean;
  initialResults?: TitleQualificationResultSummary[];
  initialPagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  initialDetail?: TitleQualificationResultDetail | null;
}) {
  const router = useRouter();
  const { pushToast } = useToast();

  const [statusData, setStatusData] = React.useState<TitleQualificationStatusData>(initialStatus);
  const [filter, setFilter] = React.useState<FilterOption>("ALL");
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [resultsLoading, setResultsLoading] = React.useState(
    Boolean(initialStatus.job?.id) && initialResults.length === 0
  );
  const [results, setResults] = React.useState<TitleQualificationResultSummary[]>(initialResults);
  const [pagination, setPagination] = React.useState(
    initialPagination ?? {
      page: 1,
      pageSize: 20,
      total: initialResults.length,
      totalPages: 1,
    }
  );

  const [selectedDetail, setSelectedDetail] = React.useState<TitleQualificationResultDetail | null>(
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
          `/api/campaigns/${statusData.campaignId}/qualification/title/results?${params.toString()}`,
          { cache: "no-store" }
        );
        const payload = (await res.json()) as {
          ok: boolean;
          data?: {
            items: TitleQualificationResultSummary[];
            pagination: typeof pagination;
          };
          error?: { message: string };
        };

        if (!active) return;

        if (!res.ok || !payload.ok || !payload.data) {
          setErrorBanner(payload.error?.message ?? "Failed to load title qualification results.");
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
          const res = await fetch(
            `/api/campaigns/${statusData.campaignId}/qualification/title/process`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jobId }),
            }
          );

          const payload = (await res.json()) as {
            ok: boolean;
            data?: TitleQualificationStatusData;
            error?: { message: string };
          };

          if (!res.ok || !payload.ok || !payload.data) {
            setErrorBanner(payload.error?.message ?? "Title qualification batch failed.");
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
                title: "Title qualification complete",
                description: `${nextJob.fitCount} FIT, ${nextJob.noFitCount} NO_FIT across ${nextJob.processedLeads} leads.`,
              });
            } else if (nextJob?.status === "COMPLETED_WITH_ERRORS") {
              pushToast({
                variant: "warning",
                title: "Title qualification finished with errors",
                description: `${nextJob.fitCount + nextJob.noFitCount} succeeded, ${nextJob.failedCount} failed.`,
              });
            }
            break;
          }
        }
      } catch {
        setErrorBanner("Network error while processing title qualification chunk.");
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
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/qualification/title/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      const payload = (await res.json()) as {
        ok: boolean;
        data?: TitleQualificationStatusData;
        error?: { message: string };
      };

      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to start title qualification.");
        setActionBusy(false);
        return;
      }

      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while starting title qualification job.");
      setActionBusy(false);
    }
  }

  async function handlePauseJob() {
    if (!statusData.job) return;
    stopLoopRef.current = true;
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/qualification/title/pause`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: statusData.job.id }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: TitleQualificationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Unable to pause title qualification job.");
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
    } catch {
      setErrorBanner("Network error while pausing title qualification job.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleResumeJob() {
    if (!statusData.job) return;
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const res = await fetch(
        `/api/campaigns/${statusData.campaignId}/qualification/title/resume`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: statusData.job.id }),
        }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: TitleQualificationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to resume title qualification job.");
        setActionBusy(false);
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while resuming title qualification job.");
      setActionBusy(false);
    }
  }

  async function handleCancelJob() {
    if (!statusData.job) return;
    stopLoopRef.current = true;
    setActionBusy(true);
    try {
      const res = await fetch(
        `/api/campaigns/${statusData.campaignId}/qualification/title/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: statusData.job.id }),
        }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: TitleQualificationStatusData;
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
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/qualification/title/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: statusData.job.id }),
      });

      const payload = (await res.json()) as {
        ok: boolean;
        data?: TitleQualificationStatusData;
        error?: { message: string };
      };

      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to retry failed title evaluations.");
        setActionBusy(false);
        return;
      }

      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while retrying failed title evaluations.");
      setActionBusy(false);
    }
  }

  async function openDetail(resultId: string) {
    setDetailLoading(true);
    try {
      const res = await fetch(
        `/api/campaigns/${statusData.campaignId}/qualification/title/results/${resultId}`,
        { cache: "no-store" }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: { result: TitleQualificationResultDetail };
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
    prereq.icpApproved &&
    prereq.companyFitCompleted &&
    prereq.titlePromptApproved &&
    prereq.hasEligibleLeads;

  const job = statusData.job;
  const progressPct =
    job && job.totalEligibleLeads > 0
      ? Math.round((job.processedLeads / job.totalEligibleLeads) * 100)
      : 0;

  const canStartNew =
    allPrereqsReady &&
    geminiConfigured &&
    !processingLoop &&
    !actionBusy &&
    (!job ||
      job.status === "COMPLETED" ||
      job.status === "COMPLETED_WITH_ERRORS" ||
      job.status === "CANCELLED" ||
      job.status === "FAILED");

  const canResume =
    Boolean(job) &&
    geminiConfigured &&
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
          title="Title Fit Qualification"
          description="Evaluate decision-maker job titles for leads at Strong Fit and Potential Fit companies using your approved ICP and approved Title Fit Prompt."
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
                  disabled={!geminiConfigured}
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
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {job ? "Run New Title Qualification" : "Start Title Qualification"}
              </Button>
            </div>
          }
        />

        <CampaignSubnav campaignId={statusData.campaignId} activeTab="title_fit" />
      </div>

      {!geminiConfigured && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-sm text-[var(--status-warning)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-medium">Gemini API key not configured</p>
            <p className="text-xs opacity-90">
              Add `GEMINI_API_KEY` to evaluate job titles. Previously saved qualification results
              remain viewable below.
            </p>
          </div>
        </div>
      )}

      {/* Prerequisites Card */}
      <Card>
        <CardHeader>
          <CardTitle>Title Fit Prerequisites & Lead Eligibility</CardTitle>
          <CardDescription>
            Only leads with usable job titles at completed Strong Fit or Potential Fit companies are
            eligible for Title Fit evaluation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href={`/campaigns/${statusData.campaignId}/intelligence`}
              className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs hover:bg-[var(--bg-subtle)]"
            >
              <span>Approved ICP</span>
              <Badge variant={prereq.icpApproved ? "success" : "warning"}>
                {prereq.icpApproved ? "Approved" : "Pending"}
              </Badge>
            </Link>
            <Link
              href={`/campaigns/${statusData.campaignId}/qualification/company`}
              className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs hover:bg-[var(--bg-subtle)]"
            >
              <span>Company Fit ({prereq.eligibleCompaniesCount} fit)</span>
              <Badge variant={prereq.companyFitCompleted ? "success" : "warning"}>
                {prereq.companyFitCompleted ? "Completed" : "Required"}
              </Badge>
            </Link>
            <Link
              href={`/campaigns/${statusData.campaignId}/prompts`}
              className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs hover:bg-[var(--bg-subtle)]"
            >
              <span>Title Fit Prompt</span>
              <Badge variant={prereq.titlePromptApproved ? "success" : "warning"}>
                {prereq.titlePromptApproved
                  ? `v${prereq.approvedPromptVersionNumber}`
                  : "Not Approved"}
              </Badge>
            </Link>
            <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
              <span>Eligible Leads ({prereq.eligibleLeadsCount})</span>
              <Badge variant={prereq.hasEligibleLeads ? "success" : "warning"}>
                {prereq.hasEligibleLeads ? "Ready" : "None Ready"}
              </Badge>
            </div>
          </div>

          {(prereq.excludedByCompanyFitCount > 0 || prereq.excludedMissingTitleCount > 0) && (
            <p className="text-xs text-[var(--ink-muted)]">
              Automatically excluded from Title Fit: {prereq.excludedByCompanyFitCount} lead
              {prereq.excludedByCompanyFitCount === 1 ? "" : "s"} from Poor Fit, Insufficient Info,
              or un-evaluated companies · {prereq.excludedMissingTitleCount} lead
              {prereq.excludedMissingTitleCount === 1 ? "" : "s"} missing a usable job title.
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

      {/* Job Overview */}
      {job && (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>Title Qualification Overview</CardTitle>
                <Badge variant={getJobStatusBadge(job.status).variant} dot>
                  {getJobStatusBadge(job.status).label}
                </Badge>
              </div>
              <CardDescription>
                Prompt locked to <span className="font-mono">v{job.promptVersionNumber}</span> (
                {job.promptName}) · Batch #{job.currentBatch} · Checkpoint #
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

            <div className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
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
                <p className="text-[11px] text-[var(--status-success)]">Fit</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-success)]">
                  {job.breakdown.FIT}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-danger)]">No Fit</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-danger)]">
                  {job.breakdown.NO_FIT}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-warning)]">Failed</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-warning)]">
                  {job.failedCount}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--ink-muted)]">Remaining</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {job.breakdown.PENDING}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Results Filter & Table */}
      <section aria-label="Title qualification results" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Title fit filters"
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
              placeholder="Search contact, title, company, or persona..."
              aria-label="Search leads by title or contact"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Contact</TableHead>
              <TableHead>Clean Job Title</TableHead>
              <TableHead>Company</TableHead>
              <TableHead>Company Fit</TableHead>
              <TableHead>Title Fit</TableHead>
              <TableHead>Decision-Maker Category</TableHead>
              <TableHead>Reasoning Summary</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {resultsLoading ? (
              <SkeletonTableRows rows={5} columns={8} />
            ) : results.length === 0 ? (
              <TableEmpty
                colSpan={8}
                icon={<UserCheck className="h-5 w-5" aria-hidden="true" />}
                title={job ? "No matching leads" : "No title qualification run started yet"}
                description={
                  job
                    ? "Try adjusting the classification filter or search query."
                    : "Complete Company Fit and approve your Title Fit Prompt above, then click Start Title Qualification."
                }
                action={
                  canStartNew ? (
                    <Button size="sm" onClick={handleStartJob}>
                      Start Title Qualification
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              results.map((item) => {
                const classBadge = getClassificationBadge(item.classification);
                const compBadge = getCompanyFitBadge(item.company.fitStatus);
                const statusBadge = getItemStatusBadge(item.status);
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
                    <TableCell>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[var(--ink-primary)]">
                          {formatContactName(item.contact)}
                        </p>
                        {item.contact.department && (
                          <p className="truncate text-[11px] text-[var(--ink-muted)]">
                            {item.contact.department}
                          </p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="font-medium text-xs text-[var(--ink-primary)]">
                      {item.evaluatedTitle}
                    </TableCell>
                    <TableCell className="text-xs text-[var(--ink-secondary)]">
                      {item.company.originalName ?? item.company.normalizedDomain ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={compBadge.variant} dot>
                        {compBadge.label}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {item.classification ? (
                        <Badge variant={classBadge.variant} dot>
                          {classBadge.label}
                        </Badge>
                      ) : (
                        <span className="text-xs text-[var(--ink-subtle)]">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-[var(--ink-secondary)]">
                      {item.matchedDecisionMakerCategory ?? "—"}
                    </TableCell>
                    <TableCell className="max-w-xs">
                      <p className="line-clamp-2 text-xs text-[var(--ink-secondary)]">
                        {item.errorMessage ?? item.reasoningSummary ?? "—"}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusBadge.variant} dot>
                        {statusBadge.label}
                      </Badge>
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

      {/* Result Detail Panel */}
      {(detailLoading || selectedDetail) && (
        <Card aria-label="Selected title qualification detail">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>
                  {detailLoading
                    ? "Loading Lead Detail..."
                    : selectedDetail
                      ? `${formatContactName(selectedDetail.contact)} · ${selectedDetail.evaluatedTitle}`
                      : "Lead Detail"}
                </CardTitle>
                {selectedDetail?.classification && (
                  <Badge
                    variant={getClassificationBadge(selectedDetail.classification).variant}
                    dot
                  >
                    {getClassificationBadge(selectedDetail.classification).label}
                  </Badge>
                )}
                {selectedDetail?.reusedFromId && (
                  <Badge variant="neutral">Reused from identical context</Badge>
                )}
              </div>
              {selectedDetail && (
                <CardDescription>
                  Prompt: {selectedDetail.promptName} (v{selectedDetail.promptVersionNumber})
                  {selectedDetail.model ? ` · Model: ${selectedDetail.model}` : ""}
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
              <div className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 sm:grid-cols-3">
                <div>
                  <p className="text-[var(--ink-muted)]">Original Job Title</p>
                  <p className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {selectedDetail.originalJobTitle}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--ink-muted)]">Evaluated Title</p>
                  <p className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {selectedDetail.evaluatedTitle}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--ink-muted)]">Matched Decision-Maker Category</p>
                  <p className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {selectedDetail.matchedDecisionMakerCategory ?? "No target persona match"}
                  </p>
                </div>
              </div>

              {selectedDetail.errorMessage && (
                <div className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3 text-[var(--status-danger)]">
                  Evaluation failed ({selectedDetail.errorCode}): {selectedDetail.errorMessage}
                </div>
              )}

              {selectedDetail.reasoningSummary && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Classification Reasoning
                  </p>
                  <p className="leading-relaxed text-[var(--ink-secondary)]">
                    {selectedDetail.reasoningSummary}
                  </p>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="font-semibold text-[var(--ink-primary)]">Supporting Evidence</p>
                  {selectedDetail.supportingEvidence.length > 0 ? (
                    <ul className="space-y-1.5">
                      {(
                        selectedDetail.supportingEvidence as Array<{
                          claim: string;
                          sourceField: string;
                          observedValue: string;
                          basis: string;
                        }>
                      ).map((ev, i) => (
                        <li
                          key={i}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[var(--ink-primary)]">
                              {ev.claim}
                            </span>
                            <Badge variant={ev.basis === "observed" ? "clay" : "neutral"}>
                              {ev.basis}
                            </Badge>
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                            {ev.sourceField}: {ev.observedValue}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[var(--ink-muted)]">No evidence items recorded.</p>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <p className="font-semibold text-[var(--ink-primary)]">Uncertainty Notes</p>
                    <p className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-[var(--ink-secondary)]">
                      {selectedDetail.uncertaintyNotes ?? "None recorded."}
                    </p>
                  </div>

                  <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[var(--ink-primary)]">
                        Associated Company Qualification
                      </p>
                      <Badge variant={getCompanyFitBadge(selectedDetail.company.fitStatus).variant}>
                        {getCompanyFitBadge(selectedDetail.company.fitStatus).label}
                        {selectedDetail.company.score !== null
                          ? ` (${selectedDetail.company.score}/100)`
                          : ""}
                      </Badge>
                    </div>
                    <p className="font-medium text-[var(--ink-secondary)]">
                      {selectedDetail.company.originalName ?? "Unnamed Company"}
                      {selectedDetail.company.normalizedDomain
                        ? ` · ${selectedDetail.company.normalizedDomain}`
                        : ""}
                    </p>
                    {selectedDetail.companyVerdict && (
                      <p className="text-[var(--ink-muted)]">{selectedDetail.companyVerdict}</p>
                    )}
                    <Link
                      href={`/campaigns/${statusData.campaignId}/qualification/company`}
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
                    >
                      Inspect in Company Fit
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
