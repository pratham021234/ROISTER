"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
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
  FinalQualificationStatusData,
  FinalQualifiedLeadDetail,
  FinalQualifiedLeadSummary,
} from "@/features/final/server/final-qualification-service";
import { cn } from "@/lib/cn";
import type { CompanyFitStatus, FinalQualificationJobStatus } from "@/types";

type FilterOption = "ALL" | "STRONG_FIT" | "POTENTIAL_FIT" | "FAILED";

const FILTER_OPTIONS: Array<{ value: FilterOption; label: string }> = [
  { value: "ALL", label: "All Qualified" },
  { value: "STRONG_FIT", label: "Strong Fit Companies" },
  { value: "POTENTIAL_FIT", label: "Potential Fit Companies" },
  { value: "FAILED", label: "Failed" },
];

function getJobStatusBadge(status: FinalQualificationJobStatus): {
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

function getCompanyFitBadge(fit: CompanyFitStatus): { label: string; variant: BadgeVariant } {
  return fit === "STRONG_FIT"
    ? { label: "Strong Fit", variant: "success" }
    : { label: "Potential Fit", variant: "clay" };
}

function formatDateLabel(iso: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toISOString().slice(0, 10);
}

export function FinalQualificationWorkspace({
  initialStatus,
  initialResults = [],
  initialPagination,
  initialDetail = null,
}: {
  initialStatus: FinalQualificationStatusData;
  initialResults?: FinalQualifiedLeadSummary[];
  initialPagination?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  initialDetail?: FinalQualifiedLeadDetail | null;
}) {
  const router = useRouter();
  const { pushToast } = useToast();

  const [statusData, setStatusData] = React.useState<FinalQualificationStatusData>(initialStatus);
  const [filter, setFilter] = React.useState<FilterOption>("ALL");
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const [resultsLoading, setResultsLoading] = React.useState(
    Boolean(initialStatus.job?.id) && initialResults.length === 0
  );
  const [results, setResults] = React.useState<FinalQualifiedLeadSummary[]>(initialResults);
  const [pagination, setPagination] = React.useState(
    initialPagination ?? {
      page: 1,
      pageSize: 20,
      total: initialResults.length,
      totalPages: 1,
    }
  );

  const [selectedDetail, setSelectedDetail] = React.useState<FinalQualifiedLeadDetail | null>(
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
          `/api/campaigns/${statusData.campaignId}/final/results?${params.toString()}`,
          { cache: "no-store" }
        );
        const payload = (await res.json()) as {
          ok: boolean;
          data?: {
            items: FinalQualifiedLeadSummary[];
            pagination: typeof pagination;
          };
          error?: { message: string };
        };

        if (!active) return;

        if (!res.ok || !payload.ok || !payload.data) {
          setErrorBanner(payload.error?.message ?? "Failed to load qualified leads.");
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
          const res = await fetch(`/api/campaigns/${statusData.campaignId}/final/process`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jobId }),
          });

          const payload = (await res.json()) as {
            ok: boolean;
            data?: FinalQualificationStatusData;
            error?: { message: string };
          };

          if (!res.ok || !payload.ok || !payload.data) {
            setErrorBanner(payload.error?.message ?? "Final qualification batch failed.");
            break;
          }

          setStatusData(payload.data);
          setRefreshTick((t) => t + 1);

          const nextJob = payload.data.job;
          const pendingRemaining = nextJob
            ? Math.max(0, nextJob.totalEligibleLeads - nextJob.processedLeads)
            : 0;

          if (
            !nextJob ||
            nextJob.status === "COMPLETED" ||
            nextJob.status === "COMPLETED_WITH_ERRORS" ||
            nextJob.status === "CANCELLED" ||
            nextJob.status === "PAUSED" ||
            nextJob.status === "FAILED" ||
            pendingRemaining === 0
          ) {
            if (nextJob?.status === "COMPLETED") {
              pushToast({
                variant: "success",
                title: "Final qualified list ready",
                description: `${nextJob.qualifiedCount} verified leads ready for CSV export.`,
              });
            } else if (nextJob?.status === "COMPLETED_WITH_ERRORS") {
              pushToast({
                variant: "warning",
                title: "Finalization finished with errors",
                description: `${nextJob.failedCount} failed records require retry before export.`,
              });
            }
            break;
          }
        }
      } catch {
        setErrorBanner("Network error while finalizing qualified leads.");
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
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/final/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: FinalQualificationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to start final qualification.");
        setActionBusy(false);
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while starting final qualification.");
      setActionBusy(false);
    }
  }

  async function handlePauseJob() {
    if (!statusData.job) return;
    stopLoopRef.current = true;
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/final/pause`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: statusData.job.id }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: FinalQualificationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Unable to pause final qualification.");
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
    } catch {
      setErrorBanner("Network error while pausing final qualification.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleResumeJob() {
    if (!statusData.job) return;
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/final/resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: statusData.job.id }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: FinalQualificationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to resume final qualification.");
        setActionBusy(false);
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while resuming final qualification.");
      setActionBusy(false);
    }
  }

  async function handleCancelJob() {
    if (!statusData.job) return;
    stopLoopRef.current = true;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/final/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: statusData.job.id }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: FinalQualificationStatusData;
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
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/final/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: statusData.job.id }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: FinalQualificationStatusData;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data || !payload.data.job) {
        setErrorBanner(payload.error?.message ?? "Unable to retry failed final records.");
        setActionBusy(false);
        return;
      }
      setStatusData(payload.data);
      setRefreshTick((t) => t + 1);
      setActionBusy(false);
      await runChunkLoop(payload.data.job.id);
    } catch {
      setErrorBanner("Network error while retrying failed final records.");
      setActionBusy(false);
    }
  }

  async function openDetail(resultId: string) {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/campaigns/${statusData.campaignId}/final/results/${resultId}`, {
        cache: "no-store",
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: { result: FinalQualifiedLeadDetail };
      };
      if (res.ok && payload.ok && payload.data) {
        setSelectedDetail(payload.data.result);
      }
    } finally {
      setDetailLoading(false);
    }
  }

  const prereq = statusData.prerequisites;
  const funnel = statusData.funnel;
  const job = statusData.job;

  const allPrereqsReady =
    prereq.importCompleted &&
    prereq.companyFitCompleted &&
    prereq.titleFitCompleted &&
    prereq.postFitValidationCompleted &&
    prereq.upstreamConsistent &&
    prereq.hasEligibleLeads;

  const pendingCount = job ? Math.max(0, job.totalEligibleLeads - job.processedLeads) : 0;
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
    pendingCount > 0;

  const canExportCsv = Boolean(job && job.status === "COMPLETED" && job.qualifiedCount > 0);
  const exportUrl = job
    ? `/api/campaigns/${statusData.campaignId}/final/export?jobId=${encodeURIComponent(job.id)}`
    : "#";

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
          title="Qualified Leads & CSV Export"
          description="Persist frozen final qualified lead snapshots that passed Company Fit, Title Fit, and Post-Fit Checks, review reconciliation metrics, and download clean CSV lists."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {canExportCsv ? (
                <a
                  href={exportUrl}
                  download
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export CSV ({job?.qualifiedCount})
                </a>
              ) : (
                <Button variant="outline" size="sm" disabled>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export CSV
                </Button>
              )}
              {canResume && job && (
                <Button size="sm" onClick={handleResumeJob}>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Resume ({pendingCount} left)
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
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {job ? "Run New Final Snapshot" : "Finalize Qualified Leads"}
              </Button>
            </div>
          }
        />

        <CampaignSubnav campaignId={statusData.campaignId} activeTab="qualified_leads" />
      </div>

      {/* Upstream Consistency Alert */}
      {prereq.consistencyError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-xs text-[var(--status-warning)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{prereq.consistencyError}</span>
        </div>
      )}

      {/* Prerequisites Status */}
      <Card>
        <CardHeader>
          <CardTitle>Final Qualification Gate & Frozen Upstream Runs</CardTitle>
          <CardDescription>
            Every lead must pass Company Fit (Strong/Potential Fit), Title Fit (FIT), and Post-Fit
            Checks (PASSED) from aligned runs within this campaign.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href={`/campaigns/${statusData.campaignId}/qualification/company`}
            className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs hover:bg-[var(--bg-subtle)]"
          >
            <span>Company Fit</span>
            <Badge variant={prereq.companyFitCompleted ? "success" : "warning"}>
              {prereq.companyFitCompleted
                ? `Completed (v${prereq.companyPromptVersionNumber ?? "—"})`
                : "Required"}
            </Badge>
          </Link>
          <Link
            href={`/campaigns/${statusData.campaignId}/qualification/title`}
            className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs hover:bg-[var(--bg-subtle)]"
          >
            <span>Title Fit</span>
            <Badge variant={prereq.titleFitCompleted ? "success" : "warning"}>
              {prereq.titleFitCompleted
                ? `Completed (v${prereq.titlePromptVersionNumber ?? "—"})`
                : "Required"}
            </Badge>
          </Link>
          <Link
            href={`/campaigns/${statusData.campaignId}/validation`}
            className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs hover:bg-[var(--bg-subtle)]"
          >
            <span>Post-Fit Checks</span>
            <Badge variant={prereq.postFitValidationCompleted ? "success" : "warning"}>
              {prereq.postFitValidationCompleted ? "Completed" : "Required"}
            </Badge>
          </Link>
          <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
            <span>Final Eligible ({prereq.eligibleLeadsCount})</span>
            <Badge variant={prereq.hasEligibleLeads ? "success" : "warning"}>
              {prereq.hasEligibleLeads ? "Ready" : "None Ready"}
            </Badge>
          </div>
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

      {/* Final Job Status */}
      {job && (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>Final Qualification Snapshot</CardTitle>
                <Badge variant={getJobStatusBadge(job.status).variant} dot>
                  {getJobStatusBadge(job.status).label}
                </Badge>
              </div>
              <CardDescription>
                Company Prompt v{job.companyPromptVersionNumber} ({job.companyPromptName}) · Title
                Prompt v{job.titlePromptVersionNumber} ({job.titlePromptName}) · Checkpoint #
                {job.lastCompletedCheckpoint}
                {job.completedAt ? ` · Completed ${formatDateLabel(job.completedAt)}` : ""}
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

            <div className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] sm:grid-cols-4 lg:divide-x lg:divide-y-0">
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--ink-muted)]">Total Eligible Leads</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {job.totalEligibleLeads}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-success)]">Final Qualified Leads</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-success)]">
                  {job.qualifiedCount}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--ink-muted)]">Excluded Across Funnel</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--ink-primary)]">
                  {job.excludedCount}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[11px] text-[var(--status-warning)]">Failed Processing</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[var(--status-warning)]">
                  {job.failedCount}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Transparent Funnel Reconciliation Summary */}
      <Card aria-label="Campaign funnel reconciliation summary">
        <CardHeader>
          <CardTitle>Campaign Funnel Reconciliation</CardTitle>
          <CardDescription>
            Exact stage-by-stage counts reconciled from persisted campaign jobs without double
            counting.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1">
              <p className="font-semibold text-[var(--ink-primary)]">1. CSV Preprocessing</p>
              <p>Total imported leads: {funnel.totalImportedLeads}</p>
              <p>Blank email exclusions: {funnel.blankEmailExclusions}</p>
              <p>Malformed email exclusions: {funnel.malformedEmailExclusions}</p>
              <p>Duplicate email exclusions: {funnel.duplicateEmailExclusions}</p>
              <p className="font-medium text-[var(--ink-primary)]">
                Remaining valid leads: {funnel.remainingAfterPreprocessing}
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1">
              <p className="font-semibold text-[var(--ink-primary)]">2. Company Fit (Accounts)</p>
              <p>Strong / Potential Fit companies: {funnel.companyFitStrongOrPotentialCompanies}</p>
              <p>Poor / Insufficient companies: {funnel.companyFitPoorOrInsufficientCompanies}</p>
              <p>Failed companies: {funnel.companyFitFailedCompanies}</p>
              <p className="text-[var(--ink-muted)]">
                Leads excluded at company/title gate: {funnel.leadsExcludedAtCompanyOrTitleGate}
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1">
              <p className="font-semibold text-[var(--ink-primary)]">3. Title Fit (Leads)</p>
              <p className="text-[var(--status-success)]">Title FIT: {funnel.titleFitCount}</p>
              <p className="text-[var(--status-danger)]">Title NO_FIT: {funnel.titleNoFitCount}</p>
              <p>Title failed records: {funnel.titleFailedCount}</p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1">
              <p className="font-semibold text-[var(--ink-primary)]">4. Post-Fit & Final List</p>
              <p>Personal email exclusions: {funnel.personalEmailExclusions}</p>
              <p>Domain mismatch exclusions: {funnel.domainMismatchExclusions}</p>
              <p>Unverifiable domains: {funnel.unverifiableValidationRecords}</p>
              <p className="font-semibold text-[var(--status-success)]">
                Final qualified leads: {funnel.finalQualifiedLeads}
              </p>
              <p>Processing failures: {funnel.finalFailedRecords}</p>
            </div>
          </div>

          <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--ink-muted)]">
            {funnel.reconciliationNotes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {/* Filters, Search & Results Table */}
      <section aria-label="Final qualified leads" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Qualified lead filters"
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
              placeholder="Search name, title, company, or email..."
              aria-label="Search final qualified leads"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Person Name (Cleaned)</TableHead>
              <TableHead>Job Title</TableHead>
              <TableHead>Company Name (Cleaned)</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Company Fit</TableHead>
              <TableHead>Title Fit</TableHead>
              <TableHead>Decision-Maker Category</TableHead>
              <TableHead>Validation Status</TableHead>
              <TableHead>Qualification Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {resultsLoading ? (
              <SkeletonTableRows rows={5} columns={9} />
            ) : results.length === 0 ? (
              <TableEmpty
                colSpan={9}
                icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
                title={job ? "No matching qualified leads" : "No final qualified run started yet"}
                description={
                  job
                    ? "Try adjusting your filter or search query."
                    : "Complete Company Fit, Title Fit, and Post-Fit Checks above, then click Finalize Qualified Leads."
                }
                action={
                  canStartNew ? (
                    <Button size="sm" onClick={handleStartJob}>
                      Finalize Qualified Leads
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              results.map((item) => {
                const companyBadge = getCompanyFitBadge(item.companyFitStatus);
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
                    <TableCell className="font-medium text-xs text-[var(--ink-primary)]">
                      {item.cleanedPersonName ?? item.originalPersonName ?? "—"}
                    </TableCell>
                    <TableCell className="text-xs text-[var(--ink-secondary)]">
                      {item.evaluatedJobTitle}
                    </TableCell>
                    <TableCell className="font-medium text-xs text-[var(--ink-primary)]">
                      {item.cleanedCompanyName ?? item.originalCompanyName ?? "—"}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[var(--ink-secondary)]">
                      {item.email}
                    </TableCell>
                    <TableCell>
                      <Badge variant={companyBadge.variant} dot>
                        {companyBadge.label}
                        {item.companyFitScore !== null ? ` (${item.companyFitScore})` : ""}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="success" dot>
                        {item.titleFitClassification}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-[var(--ink-secondary)]">
                      {item.matchedDecisionMakerCategory ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={item.status === "FAILED" ? "danger" : "success"} dot>
                        {item.status === "FAILED" ? "Failed" : item.postFitOverallStatus}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[var(--ink-muted)]">
                      {formatDateLabel(item.qualifiedAt)}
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
              {pagination.total.toLocaleString()} qualified leads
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

      {/* Detail Drawer */}
      {(detailLoading || selectedDetail) && (
        <Card aria-label="Selected final qualified lead detail">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>
                  {detailLoading
                    ? "Loading Qualification Audit..."
                    : (selectedDetail?.cleanedPersonName ??
                      selectedDetail?.originalPersonName ??
                      selectedDetail?.email)}
                </CardTitle>
                {selectedDetail && (
                  <Badge variant="success" dot>
                    QUALIFIED
                  </Badge>
                )}
              </div>
              {selectedDetail && (
                <CardDescription>
                  {selectedDetail.evaluatedJobTitle} ·{" "}
                  {selectedDetail.cleanedCompanyName ?? selectedDetail.originalCompanyName} ·{" "}
                  <span className="font-mono">{selectedDetail.email}</span>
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
                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">Preprocessing Result</p>
                  <p className="font-mono">Status: VALID · Email: {selectedDetail.email}</p>
                </div>
                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Final Qualification Decision
                  </p>
                  <p className="font-medium text-[var(--status-success)]">
                    {selectedDetail.decision ?? selectedDetail.status}
                    {selectedDetail.qualifiedAt
                      ? ` · ${formatDateLabel(selectedDetail.qualifiedAt)}`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Original vs Cleaned Names
                  </p>
                  <p>
                    Person:{" "}
                    <span className="text-[var(--ink-muted)]">
                      {selectedDetail.originalPersonName ?? "—"}
                    </span>{" "}
                    →{" "}
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {selectedDetail.cleanedPersonName ?? "—"}
                    </span>
                  </p>
                  <p>
                    Company:{" "}
                    <span className="text-[var(--ink-muted)]">
                      {selectedDetail.originalCompanyName ?? "—"}
                    </span>{" "}
                    →{" "}
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {selectedDetail.cleanedCompanyName ?? "—"}
                    </span>
                  </p>
                </div>

                <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Post-Fit Validation Outcomes
                  </p>
                  <p>
                    Personal Email Check:{" "}
                    <span className="font-mono">{selectedDetail.personalEmailResult}</span>
                  </p>
                  <p>
                    Domain Match:{" "}
                    <span className="font-mono">{selectedDetail.domainMatchResult}</span> (
                    {selectedDetail.companyDomain ?? "—"})
                  </p>
                  {selectedDetail.domainMatchExplanation && (
                    <p className="text-[var(--ink-muted)]">
                      {selectedDetail.domainMatchExplanation}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Company Fit Result & Reasoning
                  </p>
                  <p className="font-medium">
                    {selectedDetail.companyFitStatus}
                    {selectedDetail.companyFitScore !== null
                      ? ` · Score ${selectedDetail.companyFitScore}/100`
                      : ""}
                  </p>
                  <p className="text-[var(--ink-secondary)]">
                    {selectedDetail.companyFitReasoning ?? "No summary recorded."}
                  </p>
                </div>

                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Title Fit Result & Reasoning
                  </p>
                  <p className="font-medium">
                    {selectedDetail.titleFitClassification} ·{" "}
                    {selectedDetail.matchedDecisionMakerCategory ?? "—"}
                  </p>
                  <p className="text-[var(--ink-secondary)]">
                    {selectedDetail.titleFitReasoning ?? "No summary recorded."}
                  </p>
                </div>
              </div>

              <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 font-mono text-[11px] text-[var(--ink-muted)]">
                <p className="font-sans text-xs font-semibold text-[var(--ink-primary)]">
                  Frozen Upstream Provenance & Prompt Versions
                </p>
                <p>
                  Company Prompt: {selectedDetail.companyPromptName} (v
                  {selectedDetail.companyPromptVersionNumber}, id=
                  {selectedDetail.companyPromptVersionId})
                </p>
                <p>
                  Title Prompt: {selectedDetail.titlePromptName} (v
                  {selectedDetail.titlePromptVersionNumber}, id=
                  {selectedDetail.titlePromptVersionId})
                </p>
                <p>
                  References: import={selectedDetail.importJobId} · companyQual=
                  {selectedDetail.companyQualificationId} · titleQual=
                  {selectedDetail.titleQualificationId} · postFit=
                  {selectedDetail.postFitValidationId}
                </p>
              </div>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
