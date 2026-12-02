"use client";

import * as React from "react";
import { Search, ChevronLeft, ChevronRight, Users } from "lucide-react";
import {
  Badge,
  type BadgeVariant,
  Button,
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
}: {
  campaignId: string;
  refreshKey: number;
}) {
  const [status, setStatus] = React.useState<"ALL" | LeadPreprocessingStatus>("ALL");
  const [searchInput, setSearchInput] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [items, setItems] = React.useState<LeadRowItem[]>([]);
  const [pagination, setPagination] = React.useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 1,
  });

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

              return (
                <TableRow key={lead.id}>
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
    </section>
  );
}
