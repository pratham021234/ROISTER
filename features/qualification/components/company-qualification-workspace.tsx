"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  Building2,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RefreshCw,
  Search,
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
  CompanyQualificationResultDetail,
  CompanyQualificationResultSummary,
  CompanyQualificationStatusData,
} from "@/features/qualification/server/company-qualification-service";
import { cn } from "@/lib/cn";
import type {
  CompanyFitConfidence,
  CompanyFitStatus,
  CompanyQualificationItemStatus,
  CompanyQualificationJobStatus,
} from "@/types";

type FilterOption =
  "ALL" | "STRONG_FIT" | "POTENTIAL_FIT" | "POOR_FIT" | "INSUFFICIENT_INFORMATION" | "FAILED";

const FILTER_OPTIONS: Array<{ value: FilterOption; label: string }> = [
  { value: "ALL", label: "All Companies" },
  { value: "STRONG_FIT", label: "Strong Fit" },
  { value: "POTENTIAL_FIT", label: "Potential Fit" },
  { value: "POOR_FIT", label: "Poor Fit" },
  { value: "INSUFFICIENT_INFORMATION", label: "Insufficient Info" },
  { value: "FAILED", label: "Failed" },
];

function getJobStatusBadge(status: CompanyQualificationJobStatus): {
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

function getFitStatusBadge(fit: CompanyFitStatus | null): {
  label: string;
  variant: BadgeVariant;
} {
  switch (fit) {
    case "STRONG_FIT":
      return { label: "Strong Fit", variant: "success" };
    case "POTENTIAL_FIT":
      return { label: "Potential Fit", variant: "clay" };
    case "POOR_FIT":
      return { label: "Poor Fit", variant: "danger" };
    case "INSUFFICIENT_INFORMATION":
      return { label: "Insufficient Info", variant: "warning" };
    default:
      return { label: "Pending", variant: "neutral" };
  }
}

function getItemStatusBadge(status: CompanyQualificationItemStatus): {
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

function getConfidenceBadge(confidence: CompanyFitConfidence | null): BadgeVariant {
  switch (confidence) {
    case "HIGH":
      return "success";
    case "MEDIUM":
      return "honey";
    case "LOW":
      return "warning";
    default:
      return "neutral";
  }
}

export function CompanyQualificationWorkspace({
  initialStatus,
  geminiConfigured,
  initialResults = [],
  initialDetail = null,
}: {
  initialStatus: CompanyQualificationStatusData;
  geminiConfigured: boolean;
  initialResults?: CompanyQualificationResultSummary[];
  initialDetail?: CompanyQualificationResultDetail | null;
}) {
  const router = useRouter();
  const { pushToast } = useToast();

  const [statusData, setStatusData] = React.useState<CompanyQualificationStatusData>(initialStatus);
  const [filter, setFilter] = React.useState<FilterOption>("ALL");
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [resultsLoading, setResultsLoading] = React.useState(
    Boolean(initialStatus.job?.id) && initialResults.length === 0
  );
  const [results, setResults] = React.useState<CompanyQualificationResultSummary[]>(initialResults);
  const [pagination, setPagination] = React.useState({
    page: 1,
    pageSize: 20,
    total: initialResults.length,
    totalPages: 1,
  });

  const [selectedDetail, setSelectedDetail] =
    React.useState<CompanyQualificationResultDetail | null>(initialDetail);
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

  React.useEffect(() => {
    let active = true;

    async function loadResults() {
      if (!activeJobId) {
        setResults([]);
        setPagination({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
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
          `/api/campaigns/${statusData.campaignId}/qualification/company/results?${params.toString()}`,
          { cache: "no-store" }
        );
        const payload = (await res.json()) as {
          ok: boolean;
          data?: {
            items: CompanyQualificationResultSummary[];
            pagination: typeof pagination;
          };
          error?: { message: string };
        };

        if (!active) return;

        if (!res.ok || !payload.ok || !payload.data) {
          setErrorBanner(payload.error?.message ?? "Failed to load qualification results.");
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
            `/api/campaigns/${statusData.campaignId}/qualification/company/process`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jobId }),
            }
          );

          const payload = (await res.json()) as {
            ok: boolean;
            data?: CompanyQualificationStatusData;
            error?: { message: string };
          };

          if (!res.ok || !payload.ok || !payload.data) {
            setErrorBanner(payload.error?.message ?? "Qualification batch failed.");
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
                title: "Company qualification complete",
                description: `${nextJob.successfulCompanies} companies evaluated.`,
              });
            } else if (nextJob?.status === "COMPLETED_WITH_ERRORS") {
              pushToast({
                variant: "warning",
                title: "Qualification finished with errors",
                description: `${nextJob.successfulCompanies} succeeded, ${nextJob.failedCompanies} failed.`,
              });
            }
            break;
          }
        }
      } catch {
        setErrorBanner("Network error while processing qualification chunk.");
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
      const res = await fetch(
        `/api/campaigns/${statusData.campaignId}/qualification/company/start`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );

      const payload = (await res.json()) as {
        ok: boolean;
        data?: CompanyQualificationStatusData;
        error?: { message: string };
      };

      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to start company qualification.");
        setActionBusy(false);
        return;
      }

      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while starting qualification job.");
      setActionBusy(false);
    }
  }

  async function handleRetryFailed() {
    if (!statusData.job) return;
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const res = await fetch(
        `/api/campaigns/${statusData.campaignId}/qualification/company/retry`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: statusData.job.id }),
        }
      );

      const payload = (await res.json()) as {
        ok: boolean;
        data?: CompanyQualificationStatusData;
        error?: { message: string };
      };

      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to retry failed companies.");
        setActionBusy(false);
        return;
      }

      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while retrying failed evaluations.");
      setActionBusy(false);
    }
  }

  async function handlePauseJob() {
    if (!statusData.job) return;
    stopLoopRef.current = true;
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const res = await fetch(
        `/api/campaigns/${statusData.campaignId}/qualification/company/pause`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: statusData.job.id }),
        }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: CompanyQualificationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Unable to pause qualification job.");
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
    } catch {
      setErrorBanner("Network error while pausing qualification job.");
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
        `/api/campaigns/${statusData.campaignId}/qualification/company/resume`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: statusData.job.id }),
        }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: CompanyQualificationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to resume qualification job.");
        setActionBusy(false);
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while resuming qualification job.");
      setActionBusy(false);
    }
  }

  async function handleCancelJob() {
    if (!statusData.job) return;
    stopLoopRef.current = true;
    setActionBusy(true);
    try {
      const res = await fetch(
        `/api/campaigns/${statusData.campaignId}/qualification/company/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: statusData.job.id }),
        }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: CompanyQualificationStatusData;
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

  async function openDetail(resultId: string) {
    setDetailLoading(true);
    try {
      const res = await fetch(
        `/api/campaigns/${statusData.campaignId}/qualification/company/results/${resultId}`,
        { cache: "no-store" }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: { result: CompanyQualificationResultDetail };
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
    prereq.icpApproved && prereq.companyPromptApproved && prereq.hasValidLeads;
  const job = statusData.job;
  const progressPct =
    job && job.totalCompanies > 0
      ? Math.round((job.processedCompanies / job.totalCompanies) * 100)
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
          title="Company Fit Qualification"
          description="Deduplicate imported companies and evaluate account fit in resumable batches using your approved ICP and approved Company Fit Prompt."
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
              {job && job.failedCompanies > 0 && !processingLoop && (
                <Button
                  variant="outline"
                  size="sm"
                  loading={actionBusy}
                  disabled={!geminiConfigured}
                  onClick={handleRetryFailed}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry Failed ({job.failedCompanies})
                </Button>
              )}
              <Button
                size="sm"
                loading={actionBusy || processingLoop}
                disabled={!canStartNew}
                onClick={handleStartJob}
              >
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                {job ? "Run New Qualification" : "Start Company Qualification"}
              </Button>
            </div>
          }
        />

        <CampaignSubnav campaignId={statusData.campaignId} activeTab="company_fit" />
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
              Add `GEMINI_API_KEY` to evaluate companies. Previously persisted qualification results
              remain viewable below.
            </p>
          </div>
        </div>
      )}

      {!allPrereqsReady && (
        <Card>
          <CardHeader>
            <CardTitle>Prerequisites Required</CardTitle>
            <CardDescription>
              Company qualification requires preprocessed leads, an approved ICP, and an approved
              Company Fit Prompt.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <Link
              href={`/campaigns/${statusData.campaignId}`}
              className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs hover:bg-[var(--bg-subtle)]"
            >
              <span>Valid Leads ({prereq.validLeadsCount})</span>
              <Badge variant={prereq.hasValidLeads ? "success" : "warning"}>
                {prereq.hasValidLeads ? "Ready" : "Missing"}
              </Badge>
            </Link>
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
              href={`/campaigns/${statusData.campaignId}/prompts`}
              className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs hover:bg-[var(--bg-subtle)]"
            >
              <span>Company Fit Prompt</span>
              <Badge variant={prereq.companyPromptApproved ? "success" : "warning"}>
                {prereq.companyPromptApproved
                  ? `v${prereq.approvedPromptVersionNumber}`
                  : "Not Approved"}
              </Badge>
            </Link>
          </CardContent>
        </Card>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Qualification Overview & Job Status */}
      {job && (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>Qualification Overview</CardTitle>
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
              {job.processedCompanies} / {job.totalCompanies} companies ({progressPct}%)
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
                <p className="text-[11px] text-[var(--ink-muted)]">Total Companies</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {job.totalCompanies}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--ink-muted)]">Processed</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {job.processedCompanies}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-success)]">Strong Fit</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-success)]">
                  {job.breakdown.STRONG_FIT}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--accent-primary)]">Potential Fit</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--accent-primary)]">
                  {job.breakdown.POTENTIAL_FIT}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-danger)]">Poor Fit</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-danger)]">
                  {job.breakdown.POOR_FIT}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-warning)]">Insufficient Info</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-warning)]">
                  {job.breakdown.INSUFFICIENT_INFORMATION}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--ink-muted)]">Failed</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {job.failedCompanies}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Results Filter & Search */}
      <section aria-label="Company qualification results" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Company fit filters"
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

          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-subtle)]"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search company or domain..."
              aria-label="Search companies"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        <p className="text-xs text-[var(--ink-muted)]">
          AI-assisted qualification evaluated from imported CSV company data and your approved ICP —
          not independently verified external company research.
        </p>

        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Company</TableHead>
              <TableHead>Industry</TableHead>
              <TableHead>Domain</TableHead>
              <TableHead className="text-right">Fit Score</TableHead>
              <TableHead>Fit Status</TableHead>
              <TableHead>Confidence</TableHead>
              <TableHead>Key Qualification Signal</TableHead>
              <TableHead>Evaluation</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {resultsLoading ? (
              <SkeletonTableRows rows={5} columns={8} />
            ) : results.length === 0 ? (
              <TableEmpty
                colSpan={8}
                icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
                title={job ? "No matching companies" : "No company qualification run started yet"}
                description={
                  job
                    ? "Try clearing the filter or search term to inspect other evaluated companies."
                    : "Click Start Company Qualification above once prerequisites are approved to deduplicate and score accounts."
                }
                action={
                  canStartNew ? (
                    <Button size="sm" onClick={handleStartJob}>
                      Start Company Qualification
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              results.map((item) => {
                const fitBadge = getFitStatusBadge(item.fitStatus);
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
                          {item.company.originalName ?? "Unnamed Company"}
                        </p>
                        <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                          {item.company.contactCount} contact
                          {item.company.contactCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-[var(--ink-secondary)]">
                      {item.company.industry ?? "—"}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[var(--ink-secondary)]">
                      {item.company.normalizedDomain ?? item.company.originalDomain ?? "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs font-semibold text-[var(--ink-primary)]">
                      {item.fitStatus === "INSUFFICIENT_INFORMATION" ? (
                        <span className="font-sans text-[11px] font-normal text-[var(--ink-muted)]">
                          Not Scored
                        </span>
                      ) : item.score !== null ? (
                        `${item.score}/100`
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>
                      {item.fitStatus ? (
                        <Badge variant={fitBadge.variant} dot>
                          {fitBadge.label}
                        </Badge>
                      ) : (
                        <span className="text-xs text-[var(--ink-subtle)]">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {item.confidence ? (
                        <Badge variant={getConfidenceBadge(item.confidence)}>
                          {item.confidence}
                        </Badge>
                      ) : (
                        <span className="text-xs text-[var(--ink-subtle)]">—</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-xs">
                      <p className="line-clamp-2 text-xs text-[var(--ink-secondary)]">
                        {item.errorMessage ?? item.keySignal ?? "—"}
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
              {pagination.total.toLocaleString()} companies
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
        <Card aria-label="Selected company qualification detail">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>
                  {detailLoading
                    ? "Loading Company Detail..."
                    : (selectedDetail?.company.originalName ?? "Unnamed Company")}
                </CardTitle>
                {selectedDetail?.fitStatus && (
                  <Badge variant={getFitStatusBadge(selectedDetail.fitStatus).variant} dot>
                    {getFitStatusBadge(selectedDetail.fitStatus).label}
                  </Badge>
                )}
                {selectedDetail?.fitStatus === "INSUFFICIENT_INFORMATION" ? (
                  <Badge variant="neutral">Not Scored (Insufficient Data)</Badge>
                ) : (
                  selectedDetail?.score !== null &&
                  selectedDetail?.score !== undefined && (
                    <Badge variant="neutral" className="font-mono">
                      Score {selectedDetail.score}/100
                    </Badge>
                  )
                )}
                {selectedDetail?.confidence && (
                  <Badge variant={getConfidenceBadge(selectedDetail.confidence)}>
                    Confidence: {selectedDetail.confidence}
                  </Badge>
                )}
              </div>
              {selectedDetail && (
                <CardDescription>
                  Prompt: {selectedDetail.promptName} (v{selectedDetail.promptVersionNumber}) ·{" "}
                  {selectedDetail.company.normalizedDomain ??
                    selectedDetail.company.originalDomain ??
                    "No domain"}{" "}
                  · {selectedDetail.company.contactCount} imported contact
                  {selectedDetail.company.contactCount === 1 ? "" : "s"}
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
              <div className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 sm:grid-cols-4">
                <div>
                  <p className="text-[var(--ink-muted)]">Industry</p>
                  <p className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {selectedDetail.company.industry ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--ink-muted)]">Employees</p>
                  <p className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {selectedDetail.company.employeeCount ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--ink-muted)]">Revenue</p>
                  <p className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {selectedDetail.company.revenue ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--ink-muted)]">Location</p>
                  <p className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {selectedDetail.company.location ?? "—"}
                  </p>
                </div>
                {selectedDetail.companyDescription && (
                  <div className="sm:col-span-4 border-t border-[var(--border-subtle)] pt-3">
                    <p className="text-[var(--ink-muted)]">Imported Company Description</p>
                    <p className="mt-1 text-[var(--ink-secondary)] leading-relaxed">
                      {selectedDetail.companyDescription}
                    </p>
                  </div>
                )}
              </div>

              {selectedDetail.errorMessage && (
                <div className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3 text-[var(--status-danger)]">
                  Evaluation failed ({selectedDetail.errorCode}): {selectedDetail.errorMessage}
                </div>
              )}

              {selectedDetail.verdict && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-[var(--ink-primary)]">Overall Verdict</p>
                  <p className="text-sm font-medium text-[var(--ink-primary)]">
                    {selectedDetail.verdict}
                  </p>
                  {selectedDetail.reasoningSummary && (
                    <p className="text-[var(--ink-secondary)] leading-relaxed">
                      {selectedDetail.reasoningSummary}
                    </p>
                  )}
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <p className="font-semibold text-[var(--status-success)]">Positive Signals</p>
                  {selectedDetail.positiveSignals.length > 0 ? (
                    <ul className="list-disc space-y-1 pl-4 text-[var(--ink-secondary)]">
                      {selectedDetail.positiveSignals.map((sig, i) => (
                        <li key={i}>{sig}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[var(--ink-subtle)]">None identified</p>
                  )}
                </div>

                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <p className="font-semibold text-[var(--status-danger)]">
                    Negative Signals & Disqualifiers
                  </p>
                  {selectedDetail.negativeSignals.length > 0 ||
                  selectedDetail.disqualificationReasons.length > 0 ? (
                    <ul className="list-disc space-y-1 pl-4 text-[var(--ink-secondary)]">
                      {selectedDetail.disqualificationReasons.map((reason, i) => (
                        <li key={`dq-${i}`} className="font-medium text-[var(--status-danger)]">
                          Disqualifier: {reason}
                        </li>
                      ))}
                      {selectedDetail.negativeSignals.map((sig, i) => (
                        <li key={`neg-${i}`}>{sig}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[var(--ink-subtle)]">None identified</p>
                  )}
                </div>
              </div>

              {selectedDetail.criterionEvaluations.length > 0 && (
                <div className="space-y-2">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Criterion-by-Criterion Evaluation
                  </p>
                  <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
                    {(
                      selectedDetail.criterionEvaluations as Array<{
                        criterionName: string;
                        criterionType: string;
                        result: string;
                        explanation: string;
                        evidence: string | null;
                        confidence: string;
                      }>
                    ).map((crit, idx) => (
                      <div key={idx} className="space-y-1 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-[var(--ink-primary)]">
                            {crit.criterionName}{" "}
                            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                              ({crit.criterionType})
                            </span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant={
                                crit.result === "MATCH"
                                  ? "success"
                                  : crit.result === "PARTIAL_MATCH"
                                    ? "clay"
                                    : crit.result === "NO_MATCH"
                                      ? "danger"
                                      : "warning"
                              }
                            >
                              {crit.result}
                            </Badge>
                            <Badge variant="neutral">{crit.confidence}</Badge>
                          </div>
                        </div>
                        <p className="text-[var(--ink-secondary)]">{crit.explanation}</p>
                        {crit.evidence && (
                          <p className="italic text-[var(--ink-muted)]">
                            Evidence: {crit.evidence}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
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

                <div className="space-y-2">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Missing Information & Uncertainty
                  </p>
                  {selectedDetail.missingInformation.length > 0 ? (
                    <ul className="list-disc space-y-1 pl-4 text-[var(--status-warning)]">
                      {selectedDetail.missingInformation.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[var(--ink-muted)]">No missing information flagged.</p>
                  )}
                  {selectedDetail.uncertaintyNotes && (
                    <p className="rounded bg-[var(--bg-canvas)] p-2.5 text-[var(--ink-secondary)]">
                      {selectedDetail.uncertaintyNotes}
                    </p>
                  )}
                </div>
              </div>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
