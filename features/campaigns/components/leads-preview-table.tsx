"use client";

import * as React from "react";
import { Search, ChevronLeft, ChevronRight, Users, X } from "lucide-react";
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
} from "@/components/ui";
import { cn } from "@/lib/cn";
import type { CampaignLeadDecisionDetail } from "@/features/campaigns/server/campaign-service";
import type { LeadPreprocessingStatus } from "@/types";

interface LeadRowItem {
  id: string;
  sourceRowNumber: number;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  jobTitle: string | null;
  companyName: string | null;
  companyDomain: string | null;
  email: string | null;
  emailNormalized: string | null;
  industry: string | null;
  location: string | null;
  preprocessingStatus: LeadPreprocessingStatus;
  rejectionReason: string | null;
  originalData: Record<string, string>;
}

const STATUS_FILTERS: Array<{
  value: "ALL" | LeadPreprocessingStatus;
  label: string;
}> = [
  { value: "ALL", label: "All Rows" },
  { value: "VALID", label: "Valid" },
  { value: "REJECTED_BLANK_EMAIL", label: "Blank Email" },
  { value: "REJECTED_MALFORMED_EMAIL", label: "Malformed" },
  { value: "REJECTED_DUPLICATE_EMAIL", label: "Duplicate" },
];

function getStatusBadge(status: LeadPreprocessingStatus): {
  label: string;
  variant: BadgeVariant;
} {
  switch (status) {
    case "VALID":
      return { label: "Valid", variant: "success" };
    case "REJECTED_BLANK_EMAIL":
      return { label: "Blank Email", variant: "warning" };
    case "REJECTED_MALFORMED_EMAIL":
      return { label: "Malformed", variant: "danger" };
    case "REJECTED_DUPLICATE_EMAIL":
      return { label: "Duplicate", variant: "neutral" };
  }
}

export function LeadsPreviewTable({
  campaignId,
  refreshKey,
  initialDetail = null,
}: {
  campaignId: string;
  refreshKey: number;
  initialDetail?: CampaignLeadDecisionDetail | null;
}) {
  const [status, setStatus] = React.useState<"ALL" | LeadPreprocessingStatus>("ALL");
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [items, setItems] = React.useState<LeadRowItem[]>([]);
  const [selectedDetail, setSelectedDetail] = React.useState<CampaignLeadDecisionDetail | null>(
    initialDetail
  );
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState<string | null>(null);
  const [pagination, setPagination] = React.useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 1,
  });

  async function openLeadDetail(leadId: string) {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/leads/${leadId}`, {
        cache: "no-store",
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: { lead: CampaignLeadDecisionDetail };
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setDetailError(payload.error?.message ?? "Unable to load lead decision details.");
        return;
      }
      setSelectedDetail(payload.data.lead);
    } catch {
      setDetailError("Network error while loading lead decision details.");
    } finally {
      setDetailLoading(false);
    }
  }

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  React.useEffect(() => {
    let active = true;

    async function fetchLeads() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: "20",
          status,
        });
        if (debouncedSearch) {
          params.set("search", debouncedSearch);
        }

        const res = await fetch(`/api/campaigns/${campaignId}/leads?${params.toString()}`, {
          cache: "no-store",
        });
        const payload = (await res.json()) as {
          ok: boolean;
          data?: {
            items: LeadRowItem[];
            pagination: typeof pagination;
          };
          error?: { message: string };
        };

        if (!active) return;

        if (!res.ok || !payload.ok || !payload.data) {
          setError(payload.error?.message ?? "Unable to load leads.");
          setLoading(false);
          return;
        }

        setItems(payload.data.items);
        setPagination(payload.data.pagination);
        setLoading(false);
      } catch {
        if (!active) return;
        setError("Failed to fetch campaign leads.");
        setLoading(false);
      }
    }

    void fetchLeads();
    return () => {
      active = false;
    };
  }, [campaignId, page, status, debouncedSearch, refreshKey]);

  return (
    <section aria-label="Imported leads" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Lead status filters"
        >
          {STATUS_FILTERS.map((filter) => {
            const active = status === filter.value;
            return (
              <button
                key={filter.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatus(filter.value);
                  setPage(1);
                }}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                  active
                    ? "border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] text-[var(--accent-primary-hover)]"
                    : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
                )}
              >
                {filter.label}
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
            placeholder="Search email, name, company..."
            aria-label="Search imported leads"
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      {error && (
        <p className="text-xs text-[var(--status-danger)]" role="alert">
          {error}
        </p>
      )}

      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-16">Row</TableHead>
            <TableHead>Contact</TableHead>
            <TableHead>Company</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Preprocessing</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <SkeletonTableRows rows={5} columns={5} />
          ) : items.length === 0 ? (
            <TableEmpty
              colSpan={5}
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
              title="No matching lead records"
              description={
                debouncedSearch || status !== "ALL"
                  ? "Adjust the search query or preprocessing status filter to view other records."
                  : "Upload a leads CSV above to ingest and preprocess records for this campaign."
              }
            />
          ) : (
            items.map((lead) => {
              const badge = getStatusBadge(lead.preprocessingStatus);
              const fallbackTitle =
                lead.fullName ||
                [lead.firstName, lead.lastName].filter(Boolean).join(" ") ||
                Object.values(lead.originalData).find((v) => v.trim().length > 0) ||
                "Unnamed Lead";

              const isSelected = selectedDetail?.id === lead.id;

              return (
                <TableRow
                  key={lead.id}
                  onClick={() => openLeadDetail(lead.id)}
                  className={cn(
                    "cursor-pointer",
                    isSelected && "bg-[var(--accent-primary-soft)]/30"
                  )}
                >
                  <TableCell className="font-mono text-xs text-[var(--ink-muted)]">
                    #{lead.sourceRowNumber}
                  </TableCell>
                  <TableCell>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--ink-primary)]">
                        {fallbackTitle}
                      </p>
                      {lead.jobTitle && (
                        <p className="truncate text-xs text-[var(--ink-muted)]">{lead.jobTitle}</p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="min-w-0">
                      <p className="truncate text-sm text-[var(--ink-primary)]">
                        {lead.companyName ?? "—"}
                      </p>
                      {lead.companyDomain && (
                        <p className="truncate font-mono text-xs text-[var(--ink-muted)]">
                          {lead.companyDomain}
                        </p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-[var(--ink-secondary)]">
                    {lead.email ?? <span className="text-[var(--ink-subtle)]">(blank)</span>}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-0.5">
                      <Badge variant={badge.variant} dot>
                        {badge.label}
                      </Badge>
                      {lead.rejectionReason && (
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          {lead.rejectionReason}
                        </p>
                      )}
                    </div>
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
            {pagination.total.toLocaleString()} rows
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1 || loading}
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
              disabled={pagination.page >= pagination.totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {detailError && (
        <p className="text-xs text-[var(--status-danger)]" role="alert">
          {detailError}
        </p>
      )}

      {(detailLoading || selectedDetail) && (
        <Card aria-label="Selected lead decision audit">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>
                  {detailLoading
                    ? "Loading Lead Decision Audit..."
                    : (selectedDetail?.postFitValidation?.cleanedPersonName ??
                      selectedDetail?.fullName ??
                      [selectedDetail?.firstName, selectedDetail?.lastName]
                        .filter(Boolean)
                        .join(" ") ??
                      selectedDetail?.email ??
                      `Row #${selectedDetail?.sourceRowNumber}`)}
                </CardTitle>
                {selectedDetail && (
                  <Badge variant={getStatusBadge(selectedDetail.preprocessingStatus).variant} dot>
                    {getStatusBadge(selectedDetail.preprocessingStatus).label}
                  </Badge>
                )}
                {selectedDetail?.finalQualification?.decision === "QUALIFIED" ? (
                  <Badge variant="success" dot>
                    QUALIFIED
                  </Badge>
                ) : selectedDetail ? (
                  <Badge variant="neutral">Not Final Qualified</Badge>
                ) : null}
              </div>
              {selectedDetail && (
                <CardDescription>
                  Row #{selectedDetail.sourceRowNumber} · {selectedDetail.jobTitle ?? "—"} ·{" "}
                  {selectedDetail.postFitValidation?.cleanedCompanyName ??
                    selectedDetail.companyName ??
                    "—"}{" "}
                  · <span className="font-mono">{selectedDetail.email ?? "(blank)"}</span>
                </CardDescription>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedDetail(null)}
              aria-label="Close lead audit panel"
              className="rounded p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </CardHeader>

          {selectedDetail && !detailLoading && (
            <CardContent className="space-y-4 text-xs">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">1. Preprocessing Result</p>
                  <p className="font-mono">
                    Status: {selectedDetail.preprocessingStatus} · Normalized email:{" "}
                    {selectedDetail.emailNormalized ?? "—"}
                  </p>
                  <p className="text-[var(--ink-secondary)]">
                    {selectedDetail.rejectionReason ?? "Passed initial CSV email preprocessing."}
                  </p>
                </div>

                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    7. Final Qualification Decision
                  </p>
                  {selectedDetail.finalQualification ? (
                    <>
                      <p className="font-medium text-[var(--status-success)]">
                        {selectedDetail.finalQualification.decision ??
                          selectedDetail.finalQualification.status}
                        {selectedDetail.finalQualification.qualifiedAt
                          ? ` · ${selectedDetail.finalQualification.qualifiedAt}`
                          : ""}
                      </p>
                      <p className="text-[var(--ink-muted)] font-mono text-[11px]">
                        Prompts: {selectedDetail.finalQualification.companyPromptName} v
                        {selectedDetail.finalQualification.companyPromptVersionNumber} /{" "}
                        {selectedDetail.finalQualification.titlePromptName} v
                        {selectedDetail.finalQualification.titlePromptVersionNumber}
                      </p>
                    </>
                  ) : (
                    <p className="text-[var(--ink-muted)]">
                      No persisted FinalQualifiedLead record exists for this lead.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    2. Company Fit Result & Reason
                  </p>
                  {selectedDetail.companyFit ? (
                    <>
                      <p className="font-medium">
                        {selectedDetail.companyFit.fitStatus ?? selectedDetail.companyFit.status}
                        {selectedDetail.companyFit.score !== null
                          ? ` · Score ${selectedDetail.companyFit.score}/100`
                          : ""}
                        {selectedDetail.companyFit.confidence
                          ? ` · Confidence ${selectedDetail.companyFit.confidence}`
                          : ""}
                      </p>
                      <p className="text-[var(--ink-secondary)]">
                        {selectedDetail.companyFit.errorMessage ??
                          selectedDetail.companyFit.reasoningSummary ??
                          "No reasoning text recorded."}
                      </p>
                    </>
                  ) : (
                    <p className="text-[var(--ink-muted)]">Not evaluated in Company Fit.</p>
                  )}
                </div>

                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    3. Title Fit Result & Reason
                  </p>
                  {selectedDetail.titleFit ? (
                    <>
                      <p className="font-medium">
                        {selectedDetail.titleFit.classification ?? selectedDetail.titleFit.status}
                        {selectedDetail.titleFit.matchedDecisionMakerCategory
                          ? ` · ${selectedDetail.titleFit.matchedDecisionMakerCategory}`
                          : ""}
                      </p>
                      <p className="text-[var(--ink-secondary)]">
                        {selectedDetail.titleFit.errorMessage ??
                          selectedDetail.titleFit.reasoningSummary ??
                          "No reasoning text recorded."}
                      </p>
                    </>
                  ) : (
                    <p className="text-[var(--ink-muted)]">Not evaluated in Title Fit.</p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    4 & 5. Personal Email & Company Domain Validation
                  </p>
                  {selectedDetail.postFitValidation ? (
                    <>
                      <p>
                        Personal email validation:{" "}
                        <span className="font-mono">
                          {selectedDetail.postFitValidation.personalEmailResult ?? "—"}
                        </span>
                      </p>
                      <p>
                        Company email/domain validation:{" "}
                        <span className="font-mono">
                          {selectedDetail.postFitValidation.domainMatchResult ?? "—"}
                        </span>{" "}
                        ({selectedDetail.postFitValidation.emailDomain ?? "—"} vs{" "}
                        {selectedDetail.postFitValidation.normalizedCompanyDomain ?? "—"})
                      </p>
                      {selectedDetail.postFitValidation.domainMatchExplanation && (
                        <p className="text-[var(--ink-secondary)]">
                          {selectedDetail.postFitValidation.domainMatchExplanation}
                        </p>
                      )}
                      {selectedDetail.postFitValidation.rejectionReason && (
                        <p className="font-mono text-[var(--status-danger)]">
                          Post-fit status: {selectedDetail.postFitValidation.overallStatus} (
                          {selectedDetail.postFitValidation.rejectionReason})
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-[var(--ink-muted)]">Not evaluated in Post-Fit Checks.</p>
                  )}
                </div>

                <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    6. Name & Company Cleaning Results
                  </p>
                  {selectedDetail.postFitValidation ? (
                    <>
                      <p>
                        Person:{" "}
                        <span className="text-[var(--ink-muted)]">
                          {selectedDetail.postFitValidation.originalPersonName ?? "—"}
                        </span>{" "}
                        →{" "}
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {selectedDetail.postFitValidation.cleanedPersonName ?? "—"}
                        </span>
                      </p>
                      {selectedDetail.postFitValidation.personNameCleanNotes && (
                        <p className="text-[var(--ink-muted)]">
                          {selectedDetail.postFitValidation.personNameCleanNotes}
                        </p>
                      )}
                      <p>
                        Company:{" "}
                        <span className="text-[var(--ink-muted)]">
                          {selectedDetail.postFitValidation.originalCompanyName ?? "—"}
                        </span>{" "}
                        →{" "}
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {selectedDetail.postFitValidation.cleanedCompanyName ?? "—"}
                        </span>
                      </p>
                      {selectedDetail.postFitValidation.companyNameCleanNotes && (
                        <p className="text-[var(--ink-muted)]">
                          {selectedDetail.postFitValidation.companyNameCleanNotes}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-[var(--ink-muted)]">
                      Cleaning runs only after Company Fit and Title Fit qualification pass.
                    </p>
                  )}
                </div>
              </div>
            </CardContent>
          )}
        </Card>
      )}
    </section>
  );
}
