import type { Metadata } from "next";
import { Database, Cpu, Shield, SlidersHorizontal } from "lucide-react";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { PageHeader } from "@/components/navigation/page-header";
import { APP_CONFIG } from "@/lib/config";
import { getEnvironmentReadiness } from "@/lib/env";

export const metadata: Metadata = {
  title: "Settings",
  description: "Workspace configuration, database connectivity, and processing runtime settings.",
};

export default function SettingsPage() {
  const readiness = getEnvironmentReadiness();

  const runtimeChecks = [
    {
      label: "Neon PostgreSQL Runtime URL",
      keyName: "DATABASE_URL",
      configured: readiness.databaseConfigured,
      icon: Database,
      description: "Pooled connection string used for application queries and batch writes.",
    },
    {
      label: "PostgreSQL Direct Migration URL",
      keyName: "DIRECT_URL",
      configured: readiness.directDatabaseConfigured,
      icon: Database,
      description: "Direct unpooled connection string used by Prisma schema migrations.",
    },
    {
      label: "Gemini Server-Side API Key",
      keyName: "GEMINI_API_KEY",
      configured: readiness.geminiConfigured,
      icon: Cpu,
      description: "Used exclusively on the server for ICP prompt drafting and fit scoring.",
    },
    {
      label: "Session Auth Secret",
      keyName: "AUTH_SECRET",
      configured: readiness.authSecretConfigured,
      icon: Shield,
      description: "Reserved cryptographic secret for workspace authentication sessions.",
    },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Workspace Configuration"
        title="Settings"
        description="Inspect server-side environment readiness and batch qualification runtime defaults. Credentials are never exposed to the browser."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Service Connectivity</CardTitle>
            <CardDescription>
              Readiness status derived from validated server environment variables.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {runtimeChecks.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.keyName}
                  className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-[var(--ink-primary)]">
                          {item.label}
                        </p>
                        <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                          {item.keyName}
                        </code>
                      </div>
                      <p className="text-xs text-[var(--ink-muted)]">{item.description}</p>
                    </div>
                  </div>
                  <Badge variant={item.configured ? "success" : "warning"} dot>
                    {item.configured ? "Configured" : "Not Set"}
                  </Badge>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <SlidersHorizontal
                className="h-4 w-4 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
              <CardTitle>Processing Defaults</CardTitle>
            </div>
            <CardDescription>
              Configured batch and concurrency guardrails for large CSV runs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                <dt className="text-[var(--ink-muted)]">AI Model</dt>
                <dd className="font-mono text-xs font-medium text-[var(--ink-primary)]">
                  {readiness.geminiModel}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                <dt className="text-[var(--ink-muted)]">CSV Batch Chunk</dt>
                <dd className="font-mono text-xs font-medium text-[var(--ink-primary)]">
                  {APP_CONFIG.limits.csvChunkSize} rows
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                <dt className="text-[var(--ink-muted)]">AI Concurrency</dt>
                <dd className="font-mono text-xs font-medium text-[var(--ink-primary)]">
                  {APP_CONFIG.limits.aiBatchConcurrency} workers
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                <dt className="text-[var(--ink-muted)]">Max CSV Upload</dt>
                <dd className="font-mono text-xs font-medium text-[var(--ink-primary)]">
                  {Math.round(APP_CONFIG.limits.maxCsvFileSizeBytes / (1024 * 1024))} MB
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[var(--ink-muted)]">Max ICP PDF</dt>
                <dd className="font-mono text-xs font-medium text-[var(--ink-primary)]">
                  {Math.round(APP_CONFIG.limits.maxIcpPdfSizeBytes / (1024 * 1024))} MB
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
