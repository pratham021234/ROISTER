"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Clock,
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
  useToast,
} from "@/components/ui";
import { PageHeader } from "@/components/navigation/page-header";
import type { CampaignDetailData } from "@/features/campaigns/server/campaign-service";
import type { CampaignStatus, IcpExtractionStatus, ImportJobStatus } from "@/types";
import { FileDropzone } from "./file-dropzone";
import { LeadsPreviewTable } from "./leads-preview-table";
import { CampaignSubnav } from "./campaign-subnav";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getCampaignBadge(status: CampaignStatus): { label: string; variant: BadgeVariant } {
  switch (status) {
    case "DRAFT":
      return { label: "Draft", variant: "neutral" };
    case "INGESTING":
      return { label: "Ingesting", variant: "info" };
    case "READY":
      return { label: "Preprocessed", variant: "success" };
    case "PROCESSING":
      return { label: "Processing", variant: "info" };
    case "PAUSED":
      return { label: "Paused", variant: "warning" };
    case "COMPLETED":
      return { label: "Completed", variant: "success" };
    case "FAILED":
      return { label: "Needs Attention", variant: "danger" };
  }
}

function getImportBadge(status: ImportJobStatus): { label: string; variant: BadgeVariant } {
  switch (status) {
    case "PENDING":
      return { label: "Pending", variant: "neutral" };
    case "RUNNING":
      return { label: "Running", variant: "info" };
    case "PAUSED":
      return { label: "Paused", variant: "warning" };
    case "COMPLETED":
      return { label: "Completed", variant: "success" };
    case "FAILED":
      return { label: "Failed", variant: "danger" };
  }
}

function getIcpBadge(status: IcpExtractionStatus): { label: string; variant: BadgeVariant } {
  switch (status) {
    case "EXTRACTED":
      return { label: "Text Extracted", variant: "success" };
    case "NO_TEXT_OCR_REQUIRED":
      return { label: "No Extractable Text", variant: "warning" };
    case "FAILED":
      return { label: "Extraction Failed", variant: "danger" };
    case "PENDING":
      return { label: "Pending", variant: "neutral" };
  }
}

const UPCOMING_STAGES = [
  { key: "prompts", title: "AI Prompt Drafting", detail: "Editable company & title prompts" },
  { key: "company", title: "Company-Fit Scoring", detail: "ICP account qualification" },
  { key: "title", title: "Title-Fit Scoring", detail: "Decision-maker evaluation" },
  { key: "hygiene", title: "Hygiene & Export", detail: "Name cleaning & verified CSV" },
] as const;

export function CampaignDetailWorkspace({
  initialCampaign,
  storageConfigured,
  storageReason,
  maxCsvUploadMb,
  maxIcpPdfMb,
}: {
  initialCampaign: CampaignDetailData;
  storageConfigured: boolean;
  storageReason?: string;
  maxCsvUploadMb: number;
  maxIcpPdfMb: number;
}) {
  const router = useRouter();
  const { pushToast } = useToast();

  const [campaign, setCampaign] = React.useState<CampaignDetailData>(initialCampaign);
  const [csvBusy, setCsvBusy] = React.useState(false);
  const [csvBusyLabel, setCsvBusyLabel] = React.useState("Uploading CSV...");
  const [csvError, setCsvError] = React.useState<string | null>(null);

  const [icpBusy, setIcpBusy] = React.useState(false);
  const [icpError, setIcpError] = React.useState<string | null>(null);

  const [leadsRefreshKey, setLeadsRefreshKey] = React.useState(0);

  const refreshCampaign = React.useCallback(async () => {
    const res = await fetch(`/api/campaigns/${campaign.id}`, { cache: "no-store" });
    const payload = (await res.json()) as {
      ok: boolean;
      data?: { campaign: CampaignDetailData };
    };
    if (res.ok && payload.ok && payload.data) {
      setCampaign(payload.data.campaign);
      setLeadsRefreshKey((k) => k + 1);
      router.refresh();
    }
  }, [campaign.id, router]);

  async function handleCsvUpload(file: File) {
    setCsvError(null);
    setCsvBusy(true);
    setCsvBusyLabel("Validating & uploading CSV...");

    try {
      const formData = new FormData();
      formData.append("fileType", "LEADS_CSV");
      formData.append("file", file);

      const uploadRes = await fetch(`/api/campaigns/${campaign.id}/files`, {
        method: "POST",
        body: formData,
      });

      const uploadPayload = (await uploadRes.json()) as {
        ok: boolean;
        data?: { file: { id: string; originalFileName: string } };
        error?: { message: string };
      };

      if (!uploadRes.ok || !uploadPayload.ok || !uploadPayload.data) {
        setCsvError(uploadPayload.error?.message ?? "CSV upload failed.");
        setCsvBusy(false);
        return;
      }

      setCsvBusyLabel("Streaming batches & preprocessing emails...");

      const importRes = await fetch(`/api/campaigns/${campaign.id}/imports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId: uploadPayload.data.file.id }),
      });

      const importPayload = (await importRes.json()) as {
        ok: boolean;
        error?: { message: string };
      };

      await refreshCampaign();

      if (!importRes.ok || !importPayload.ok) {
        setCsvError(importPayload.error?.message ?? "CSV preprocessing encountered an error.");
        setCsvBusy(false);
        return;
      }

      pushToast({
        variant: "success",
        title: "CSV imported and preprocessed",
        description: `${file.name} has been processed in batches.`,
      });
    } catch {
      setCsvError("Network error while uploading or importing CSV.");
    } finally {
      setCsvBusy(false);
    }
  }

  async function handleResumeOrRetryImport(importJobId?: string, fileId?: string) {
    setCsvError(null);
    setCsvBusy(true);
    setCsvBusyLabel("Resuming batch import from checkpoint...");

    try {
      const res = await fetch(`/api/campaigns/${campaign.id}/imports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(importJobId ? { importJobId } : { fileId }),
      });

      const payload = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };

      await refreshCampaign();

      if (!res.ok || !payload.ok) {
        setCsvError(payload.error?.message ?? "Unable to complete CSV import.");
      } else {
        pushToast({
          variant: "success",
          title: "Import completed",
          description: "All pending batches have been committed.",
        });
      }
    } catch {
      setCsvError("Network error while resuming import.");
    } finally {
      setCsvBusy(false);
    }
  }

  async function handleIcpUpload(file: File) {
    setIcpError(null);
    setIcpBusy(true);

    try {
      const formData = new FormData();
      formData.append("fileType", "ICP_PDF");
      formData.append("file", file);

      const res = await fetch(`/api/campaigns/${campaign.id}/files`, {
        method: "POST",
        body: formData,
      });

      const payload = (await res.json()) as {
        ok: boolean;
        data?: {
          extraction: { status: IcpExtractionStatus; message: string };
        };
        error?: { message: string };
      };

      if (!res.ok || !payload.ok || !payload.data) {
        setIcpError(payload.error?.message ?? "ICP PDF upload failed.");
        setIcpBusy(false);
        return;
      }

      await refreshCampaign();

      const status = payload.data.extraction.status;
      pushToast({
        variant: status === "EXTRACTED" ? "success" : "warning",
        title:
          status === "EXTRACTED" ? "ICP PDF text extracted" : "PDF uploaded (no text extracted)",
        description: payload.data.extraction.message,
      });
    } catch {
      setIcpError("Network error while uploading ICP PDF.");
    } finally {
      setIcpBusy(false);
    }
  }

  const campaignBadge = getCampaignBadge(campaign.status);
  const latestImport = campaign.latestImportJob;
  const activeCsv = campaign.activeCsvFile;
  const activeIcp = campaign.activeIcpFile;

  const canResumeImport =
    Boolean(latestImport) &&
    (latestImport?.status === "FAILED" ||
      latestImport?.status === "PAUSED" ||
      latestImport?.status === "PENDING");

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link
          href="/campaigns"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Campaigns
        </Link>

        <PageHeader
          eyebrow={`Created ${new Date(campaign.createdAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}`}
          title={campaign.name}
          description={
            campaign.description ??
            "Upload your raw lead CSV and Ideal Customer Profile PDF to prepare this campaign for qualification."
          }
          actions={
            <Badge variant={campaignBadge.variant} dot>
              {campaignBadge.label}
            </Badge>
          }
        />

        <CampaignSubnav campaignId={campaign.id} activeTab="overview" />
      </div>

      {!storageConfigured && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-sm text-[var(--status-warning)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-medium">File storage configuration pending</p>
            <p className="text-xs opacity-90">
              {storageReason ??
                "Configure Vercel Blob credentials in your deployment environment before uploading files."}
            </p>
          </div>
        </div>
      )}

      {/* Guided Ingestion: CSV + ICP PDF */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* CSV Upload Card */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <FileSpreadsheet
                  className="h-4 w-4 text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
                <CardTitle>Lead List CSV</CardTitle>
              </div>
              <CardDescription>
                Streamed in batches with blank, malformed, and duplicate email checks.
              </CardDescription>
            </div>
            {latestImport && (
              <Badge variant={getImportBadge(latestImport.status).variant} dot>
                {getImportBadge(latestImport.status).label}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <FileDropzone
              id="csv-upload-input"
              accept=".csv,text/csv"
              label={activeCsv ? "Replace leads CSV file" : "Drop leads CSV here or browse"}
              helperText={`UTF-8 CSV up to ${maxCsvUploadMb} MB · Header row required`}
              disabled={!storageConfigured}
              busy={csvBusy}
              busyLabel={csvBusyLabel}
              error={csvError}
              onFileSelected={handleCsvUpload}
            />

            {activeCsv && (
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--ink-primary)]">
                    {activeCsv.originalFileName}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                    {formatBytes(activeCsv.fileSize)} ·{" "}
                    {activeCsv.storageProvider === "VERCEL_BLOB" ? "Vercel Blob" : "Local Storage"}
                  </p>
                </div>
                {canResumeImport && (
                  <Button
                    variant="outline"
                    size="sm"
                    loading={csvBusy}
                    onClick={() => handleResumeOrRetryImport(latestImport?.id, activeCsv.id)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Resume Import
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* ICP PDF Upload Card */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <CardTitle>Ideal Customer Profile PDF</CardTitle>
              </div>
              <CardDescription>
                Extract readable ICP criteria for upcoming company and title-fit prompting.
              </CardDescription>
            </div>
            {activeIcp?.extraction && (
              <Badge variant={getIcpBadge(activeIcp.extraction.status).variant} dot>
                {getIcpBadge(activeIcp.extraction.status).label}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <FileDropzone
              id="icp-pdf-upload-input"
              accept=".pdf,application/pdf"
              label={activeIcp ? "Replace ICP PDF document" : "Drop ICP PDF here or browse"}
              helperText={`Digital PDF up to ${maxIcpPdfMb} MB · Extracted text saved to campaign`}
              disabled={!storageConfigured}
              busy={icpBusy}
              busyLabel="Validating signature & extracting PDF text..."
              error={icpError}
              onFileSelected={handleIcpUpload}
            />

            {activeIcp && (
              <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--ink-primary)]">
                      {activeIcp.originalFileName}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {formatBytes(activeIcp.fileSize)}
                      {activeIcp.extraction?.pageCount
                        ? ` · ${activeIcp.extraction.pageCount} pages`
                        : ""}
                      {activeIcp.extraction?.characterCount
                        ? ` · ${activeIcp.extraction.characterCount.toLocaleString()} chars`
                        : ""}
                    </p>
                  </div>
                  {activeIcp.extraction?.status === "EXTRACTED" && (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-[var(--status-success)]"
                      aria-hidden="true"
                    />
                  )}
                </div>

                {activeIcp.extraction?.status === "NO_TEXT_OCR_REQUIRED" && (
                  <p className="rounded bg-[var(--status-warning-bg)] px-2.5 py-2 text-xs text-[var(--status-warning)]">
                    {activeIcp.extraction.errorMessage ??
                      "No extractable text found. OCR is not currently supported."}
                  </p>
                )}

                {activeIcp.extraction?.extractedTextPreview && (
                  <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                    {activeIcp.extraction.extractedTextPreview}
                    {activeIcp.extraction.characterCount > 1200 ? "\n…" : ""}
                  </pre>
                )}

                {activeIcp.extraction?.status === "EXTRACTED" && (
                  <div className="flex justify-end pt-1">
                    <Link
                      href={`/campaigns/${campaign.id}/intelligence`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--accent-primary)]/30 bg-[var(--accent-primary-soft)] px-3 text-xs font-medium text-[var(--accent-primary-hover)] hover:opacity-90"
                    >
                      Open ICP Intelligence
                    </Link>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Import & Preprocessing Reconciliation Summary */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Import & Preprocessing Reconciliation</CardTitle>
            <CardDescription>
              Actual persisted counts from streaming CSV ingestion and email validation checks.
            </CardDescription>
          </div>
          {latestImport && (
            <span className="font-mono text-xs text-[var(--ink-muted)]">
              Checkpoint: Batch #{latestImport.currentBatch} · Row{" "}
              {latestImport.lastCompletedCheckpoint}
            </span>
          )}
        </CardHeader>
        <CardContent className="space-y-5">
          {!latestImport ? (
            <p className="text-sm text-[var(--ink-muted)]">
              No CSV import has run yet. Upload a CSV lead list above to view row reconciliation and
              preprocessed records.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <p className="text-[11px] text-[var(--ink-muted)]">Total Imported</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[var(--ink-primary)]">
                    {latestImport.processedRows.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)]/60 p-3">
                  <p className="text-[11px] text-[var(--status-success)]">Remaining Valid</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[var(--status-success)]">
                    {latestImport.remainingRows.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <p className="text-[11px] text-[var(--ink-muted)]">Blank Email</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[var(--ink-primary)]">
                    {latestImport.blankEmailCount.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <p className="text-[11px] text-[var(--ink-muted)]">Malformed Email</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[var(--ink-primary)]">
                    {latestImport.malformedEmailCount.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <p className="text-[11px] text-[var(--ink-muted)]">Duplicate Email</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[var(--ink-primary)]">
                    {latestImport.duplicateEmailCount.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <p className="text-[11px] text-[var(--ink-muted)]">Parse Failures</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-[var(--ink-primary)]">
                    {latestImport.failedRows.toLocaleString()}
                  </p>
                </div>
              </div>

              {latestImport.errorSummary && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]"
                >
                  Import halted: {latestImport.errorSummary}
                </div>
              )}

              {latestImport.detectedHeaders.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-[var(--ink-muted)] mr-1">Detected CSV Columns:</span>
                  {latestImport.detectedHeaders.map((header) => (
                    <code
                      key={header}
                      className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]"
                    >
                      {header}
                    </code>
                  ))}
                </div>
              )}

              {latestImport.recentRowErrors.length > 0 && (
                <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/50 p-3.5">
                  <p className="text-xs font-semibold text-[var(--status-warning)]">
                    Row-Level CSV Parse Errors ({latestImport.rowErrorsCount} total)
                  </p>
                  <ul className="space-y-1 font-mono text-[11px] text-[var(--ink-secondary)]">
                    {latestImport.recentRowErrors.map((err) => (
                      <li key={err.id}>
                        Row #{err.sourceRowNumber} [{err.errorCode}]: {err.errorMessage}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Preprocessed Leads Table */}
      <LeadsPreviewTable campaignId={campaign.id} refreshKey={leadsRefreshKey} />

      {/* Upcoming Pipeline Stages (Honest Pending State) */}
      <Card>
        <CardHeader>
          <CardTitle>Qualification & Export Stages</CardTitle>
          <CardDescription>
            Upcoming evaluation stages remain pending until AI prompt drafting and qualification are
            activated in later milestones.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="grid divide-y divide-[var(--border-subtle)] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            {UPCOMING_STAGES.map((stage) => (
              <div key={stage.key} className="flex items-start justify-between gap-3 p-5">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-[var(--ink-primary)]">{stage.title}</p>
                  <p className="text-xs text-[var(--ink-muted)]">{stage.detail}</p>
                </div>
                <Badge variant="neutral" className="shrink-0">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  Pending
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
