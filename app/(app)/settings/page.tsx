import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Database, Cpu, Shield, HardDrive, SlidersHorizontal, type LucideIcon } from "lucide-react";
import {
  Badge,
  type BadgeVariant,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  SkeletonCard,
} from "@/components/ui";
import { PageHeader } from "@/components/navigation/page-header";
import { checkDatabaseConnection } from "@/lib/db";
import { getEnvironmentReadiness, getWorkspaceRuntimeConfig } from "@/lib/env";

export const metadata: Metadata = {
  title: "Settings",
  description: "Workspace configuration, database connectivity, and processing runtime settings.",
};

interface RuntimeCheckItem {
  label: string;
  keyName: string;
  statusLabel: string;
  badgeVariant: BadgeVariant;
  icon: LucideIcon;
  description: string;
}

async function SettingsRuntimeContent() {
  await connection();
  const [readiness, dbStatus, runtimeConfig] = await Promise.all([
    Promise.resolve(getEnvironmentReadiness()),
    checkDatabaseConnection(),
    Promise.resolve(getWorkspaceRuntimeConfig()),
  ]);

  const runtimeChecks: RuntimeCheckItem[] = [
    {
      label: "Neon PostgreSQL Runtime URL",
      keyName: "DATABASE_URL",
      statusLabel: !readiness.databaseConfigured
        ? "Not Set"
        : dbStatus.connected
          ? "Connected"
          : "Unreachable",
      badgeVariant: !readiness.databaseConfigured
        ? "warning"
        : dbStatus.connected
          ? "success"
          : "warning",
      icon: Database,
      description:
        "Required pooled connection string used for application queries and batch writes.",
    },
    {
      label: "PostgreSQL Direct Migration URL",
      keyName: "DIRECT_URL",
      statusLabel: readiness.directDatabaseConfigured ? "Configured" : "Optional",
      badgeVariant: readiness.directDatabaseConfigured ? "success" : "neutral",
      icon: Database,
      description:
        "Recommended unpooled URL for Neon schema migrations (falls back to DATABASE_URL when unset).",
    },
    {
      label: "File Storage Provider",
      keyName:
        readiness.storageProvider === "vercel-blob" ? "BLOB_READ_WRITE_TOKEN" : "STORAGE_PROVIDER",
      statusLabel: readiness.storageConfigured
        ? readiness.storageProvider === "vercel-blob"
          ? "Vercel Blob"
          : "Local Dev"
        : "Not Set",
      badgeVariant: readiness.storageConfigured ? "success" : "warning",
      icon: HardDrive,
      description:
        readiness.storageReason ?? "Stores uploaded CSV and ICP PDF files outside PostgreSQL.",
    },
    {
      label: "Gemini Server-Side API Key",
      keyName: "GEMINI_API_KEY",
      statusLabel: readiness.geminiConfigured ? "Configured" : "Not Set",
      badgeVariant: readiness.geminiConfigured ? "success" : "neutral",
      icon: Cpu,
      description:
        "Required on the server for ICP profile synthesis, prompt generation/testing, and Company/Title Fit evaluation.",
    },
    {
      label: "Worker / Cron Bearer Secret",
      keyName: "WORKER_CRON_SECRET",
      statusLabel: readiness.workerSecretConfigured ? "Configured" : "Not Set",
      badgeVariant: readiness.workerSecretConfigured ? "success" : "warning",
      icon: Shield,
      description:
        "Required Bearer token guarding GET/POST /api/internal/worker/tick (falls back to CRON_SECRET when unset).",
    },
    {
      label: "Session Auth Secret",
      keyName: "AUTH_SECRET",
      statusLabel: readiness.authSecretConfigured
        ? "Configured (Inactive)"
        : "Single-Workspace Mode",
      badgeVariant: "neutral",
      icon: Shield,
      description:
        "Reserved secret for future workspace session middleware. Requests currently resolve to the single default-workspace scope.",
    },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Service Connectivity</CardTitle>
          <CardDescription>
            Live readiness status derived from validated server environment variables and PostgreSQL
            connectivity.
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
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-[var(--ink-primary)]">{item.label}</p>
                      <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                        {item.keyName}
                      </code>
                    </div>
                    <p className="text-xs text-[var(--ink-muted)]">{item.description}</p>
                  </div>
                </div>
                <Badge
                  variant={item.badgeVariant}
                  dot
                  className="self-start sm:self-center shrink-0"
                >
                  {item.statusLabel}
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
            Server-configured batch and upload limits enforced during CSV/PDF upload validation and
            chunked qualification processing.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="space-y-3 text-sm">
            {runtimeConfig.items.map((item, index) => {
              const isLast = index === runtimeConfig.items.length - 1;
              return (
                <div
                  key={item.label}
                  className={
                    isLast
                      ? "flex items-center justify-between"
                      : "flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5"
                  }
                >
                  <dt className="text-[var(--ink-muted)]">{item.label}</dt>
                  <dd className="font-mono text-xs font-medium text-[var(--ink-primary)]">
                    {item.value}
                  </dd>
                </div>
              );
            })}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Workspace Configuration"
        title="Settings"
        description="Inspect server-side environment readiness and planned processing configuration. Credentials are never exposed to the browser."
      />

      <Suspense
        fallback={
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <SkeletonCard />
            </div>
            <SkeletonCard />
          </div>
        }
      >
        <SettingsRuntimeContent />
      </Suspense>
    </div>
  );
}
