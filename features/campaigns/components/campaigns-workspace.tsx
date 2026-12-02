"use client";

import * as React from "react";
import {
  FileSpreadsheet,
  FileText,
  Sparkles,
  ShieldCheck,
  Plus,
  ArrowRight,
  FolderPlus,
} from "lucide-react";
import {
  Button,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Dialog,
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableEmpty,
} from "@/components/ui";
import { PageHeader } from "@/components/navigation/page-header";

const WORKFLOW_STAGES = [
  {
    step: "01",
    title: "Import CSV & ICP PDF",
    description:
      "Stream lead spreadsheets in batches and extract structured Ideal Customer Profile criteria from your ICP PDF.",
    icon: FileSpreadsheet,
  },
  {
    step: "02",
    title: "Editable Fit Prompts",
    description:
      "Review and refine AI-generated company-fit and title-fit evaluation prompts before scoring records.",
    icon: Sparkles,
  },
  {
    step: "03",
    title: "Checkpoint Qualification",
    description:
      "Evaluate company and decision-maker fit with controlled concurrency and resumable batch checkpoints.",
    icon: FileText,
  },
  {
    step: "04",
    title: "Contact Hygiene & Export",
    description:
      "Validate email syntax and domain alignment, clean person and company names, and export verified CSV lists.",
    icon: ShieldCheck,
  },
] as const;

export function CampaignsWorkspace() {
  const [infoOpen, setInfoOpen] = React.useState(false);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Outbound Workspace"
        title="Campaigns"
        description="Import raw lead lists, qualify accounts and decision-makers against your Ideal Customer Profile, and export verified contacts."
        actions={
          <Button onClick={() => setInfoOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Campaign
          </Button>
        }
      />

      {/* Campaign list table with honest zero-state */}
      <section aria-label="Campaign directory" className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">All Campaigns</h2>
            <Badge variant="neutral" className="font-mono">
              0
            </Badge>
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            Stored in PostgreSQL · Ready for campaign ingestion
          </p>
        </div>

        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Campaign</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Current Stage</TableHead>
              <TableHead className="text-right">Leads Imported</TableHead>
              <TableHead className="text-right">Qualified</TableHead>
              <TableHead className="text-right">Updated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableEmpty
              colSpan={6}
              icon={<FolderPlus className="h-5 w-5" aria-hidden="true" />}
              title="No qualification campaigns yet"
              description="This workspace does not have any campaigns yet. Once campaign creation and CSV/ICP ingestion are enabled in the next milestone, active runs and checkpoint states will appear here."
              action={
                <Button variant="outline" size="sm" onClick={() => setInfoOpen(true)}>
                  View pipeline readiness
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              }
            />
          </TableBody>
        </Table>
      </section>

      {/* Structural pipeline overview */}
      <section aria-label="Qualification workflow overview">
        <Card>
          <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Qualification Pipeline Architecture</CardTitle>
              <CardDescription>
                Every campaign moves through four deterministic, checkpointed stages.
              </CardDescription>
            </div>
            <Badge variant="clay">Foundation Ready</Badge>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STAGES.map((stage) => {
                const Icon = stage.icon;
                return (
                  <div
                    key={stage.step}
                    className="flex flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--accent-primary)]">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="font-mono text-xs font-medium text-[var(--ink-subtle)]">
                          {stage.step}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                          {stage.title}
                        </h3>
                        <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
                          {stage.description}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </section>

      <Dialog
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        title="Campaign Creation Staged"
        description="Prompt 0 establishes the application shell, design system, and database foundation."
        footer={
          <Button variant="primary" size="sm" onClick={() => setInfoOpen(false)}>
            Understood
          </Button>
        }
      >
        <div className="space-y-3 text-sm text-[var(--ink-secondary)] leading-relaxed">
          <p>
            Campaign creation, streaming CSV ingestion, and ICP PDF extraction are intentionally
            deferred to the next build phase so each processing stage is engineered and verified
            independently.
          </p>
          <p className="text-xs text-[var(--ink-muted)]">
            Verify database and Gemini API readiness anytime under{" "}
            <span className="font-medium text-[var(--ink-primary)]">Settings</span>.
          </p>
        </div>
      </Dialog>
    </div>
  );
}
