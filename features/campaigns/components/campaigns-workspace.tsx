"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, ArrowRight, FolderPlus, Database } from "lucide-react";
import {
  Button,
  Badge,
  type BadgeVariant,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
  TableEmpty,
} from "@/components/ui";
import { PageHeader } from "@/components/navigation/page-header";
import type { CampaignListItem } from "@/features/campaigns/server/campaign-service";
import type { CampaignStatus } from "@/types";
import { NewCampaignDialog } from "./new-campaign-dialog";

const WORKFLOW_STAGES = [
  {
    step: "01",
    tag: "Ingestion",
    title: "Import CSV & ICP PDF",
    description:
      "Stream lead spreadsheets in batches and extract structured Ideal Customer Profile criteria from your ICP PDF.",
  },
  {
    step: "02",
    tag: "Prompting",
    title: "Editable Fit Prompts",
    description:
      "Review and refine AI-generated company-fit and title-fit evaluation prompts before scoring records.",
  },
  {
    step: "03",
    tag: "Scoring",
    title: "Checkpoint Qualification",
    description:
      "Evaluate company and decision-maker fit with controlled concurrency and resumable batch checkpoints.",
  },
  {
    step: "04",
    tag: "Hygiene",
    title: "Contact Hygiene & Export",
    description:
      "Validate email syntax and domain alignment, clean person and company names, and export verified CSV lists.",
  },
] as const;

function getStatusBadge(status: CampaignStatus): { label: string; variant: BadgeVariant } {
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

function getStageSummary(campaign: CampaignListItem): string {
  const hasLeads = campaign.latestImport?.status === "COMPLETED";
  const hasIcp = campaign.icpStatus === "EXTRACTED";

  if (hasLeads && hasIcp) return "CSV Preprocessed · ICP Ready";
  if (hasLeads) return "CSV Preprocessed · ICP Pending";
  if (hasIcp) return "ICP Extracted · CSV Pending";
  if (campaign.latestImport?.status === "FAILED") return "Import Halted at Checkpoint";
  return "Awaiting CSV & ICP Upload";
}

export interface CampaignsWorkspaceProps {
  initialCampaigns?: CampaignListItem[];
  databaseConfigured?: boolean;
  databaseConnected?: boolean;
}

export function CampaignsWorkspace({
  initialCampaigns = [],
  databaseConfigured = false,
  databaseConnected = false,
}: CampaignsWorkspaceProps) {
  const [optimisticCampaigns, setOptimisticCampaigns] = React.useState<CampaignListItem[]>([]);
  const [createOpen, setCreateOpen] = React.useState(false);

  const campaigns = React.useMemo(() => {
    const initialIds = new Set(initialCampaigns.map((c) => c.id));
    return [...optimisticCampaigns.filter((c) => !initialIds.has(c.id)), ...initialCampaigns];
  }, [optimisticCampaigns, initialCampaigns]);

  const databaseStatusText = !databaseConfigured
    ? "Database setup pending · Configure DATABASE_URL in Settings"
    : !databaseConnected
      ? "PostgreSQL unreachable · Check connection in Settings"
      : "PostgreSQL connected · Campaign storage active";

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Outbound Workspace"
        title="Campaigns"
        description="Import raw lead lists, qualify accounts and decision-makers against your Ideal Customer Profile, and export verified contacts."
        actions={
          <Button onClick={() => setCreateOpen(true)} disabled={!databaseConnected}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Campaign
          </Button>
        }
      />

      {!databaseConnected && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-xs text-[var(--status-warning)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Database className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-medium">
                {!databaseConfigured
                  ? "PostgreSQL credentials are not configured"
                  : "PostgreSQL database is currently unreachable"}
              </p>
              <p className="opacity-90">
                Configure `DATABASE_URL` in your environment and run Prisma migrations to create and
                persist campaigns.
              </p>
            </div>
          </div>
          <Link
            href="/settings"
            className="inline-flex shrink-0 items-center gap-1 font-medium underline underline-offset-4"
          >
            Check Settings
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Campaign directory table */}
      <section aria-label="Campaign directory" className="space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">All Campaigns</h2>
            <Badge variant="neutral" className="font-mono">
              {campaigns.length}
            </Badge>
          </div>
          <p className="text-xs text-[var(--ink-muted)]">{databaseStatusText}</p>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Campaign</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Current Stage</TableHead>
              <TableHead className="text-right">Leads Imported</TableHead>
              <TableHead className="text-right">Valid Remaining</TableHead>
              <TableHead className="text-right">Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {campaigns.length === 0 ? (
              <TableEmpty
                colSpan={6}
                icon={<FolderPlus className="h-5 w-5" aria-hidden="true" />}
                title="No qualification campaigns yet"
                description={
                  databaseConnected
                    ? "Create your first campaign to upload a lead CSV, extract your ICP PDF, and run email preprocessing checks."
                    : "Connect your Neon PostgreSQL database to create campaigns and persist ingested lead records."
                }
                action={
                  databaseConnected ? (
                    <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      New Campaign
                    </Button>
                  ) : (
                    <Link
                      href="/settings"
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                    >
                      Inspect database status
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )
                }
              />
            ) : (
              campaigns.map((campaign) => {
                const badge = getStatusBadge(campaign.status);
                return (
                  <TableRow key={campaign.id}>
                    <TableCell>
                      <Link
                        href={`/campaigns/${campaign.id}`}
                        className="group block space-y-0.5 focus-visible:outline-none"
                      >
                        <span className="font-medium text-[var(--ink-primary)] transition-colors group-hover:text-[var(--accent-primary)]">
                          {campaign.name}
                        </span>
                        {campaign.description && (
                          <p className="line-clamp-1 max-w-md text-xs text-[var(--ink-muted)]">
                            {campaign.description}
                          </p>
                        )}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant={badge.variant} dot>
                        {badge.label}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-[var(--ink-secondary)]">
                      {getStageSummary(campaign)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-[var(--ink-primary)]">
                      {campaign.totalLeadsCount.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs font-medium text-[var(--ink-primary)]">
                      {campaign.validLeadsCount.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-[var(--ink-muted)]">
                      {new Date(campaign.updatedAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                      })}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </section>

      {/* Structural pipeline overview */}
      <section aria-label="Qualification workflow overview">
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Qualification Pipeline Architecture</CardTitle>
              <CardDescription>
                Every campaign moves through four deterministic, checkpointed stages.
              </CardDescription>
            </div>
            <Badge variant="clay" className="self-start sm:self-center">
              Ingestion Active
            </Badge>
          </CardHeader>
          <CardContent className="p-0">
            <div className="grid divide-y divide-[var(--border-subtle)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
              {WORKFLOW_STAGES.map((stage) => (
                <div key={stage.step} className="flex flex-col justify-between gap-4 p-6">
                  <div className="space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-[var(--accent-primary)]">
                        {stage.step}
                      </span>
                      <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--ink-subtle)]">
                        {stage.tag}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                        {stage.title}
                      </h3>
                      <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                        {stage.description}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </section>

      <NewCampaignDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(created) => setOptimisticCampaigns((prev) => [created, ...prev])}
      />
    </div>
  );
}
