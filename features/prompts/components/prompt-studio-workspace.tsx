"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  GitCompare,
  History,
  Lock,
  RotateCcw,
  Save,
  Sparkles,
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
  FormField,
  Input,
  Textarea,
  useToast,
} from "@/components/ui";
import { PageHeader } from "@/components/navigation/page-header";
import { CampaignSubnav } from "@/features/campaigns/components/campaign-subnav";
import type {
  CampaignPromptStudioState,
  PromptTestRunItem,
  PromptVersionItem,
} from "@/features/prompts/server/prompt-studio-service";
import type { PromptTestOutput } from "@/lib/ai/schemas/prompt-schema";
import { cn } from "@/lib/cn";
import type { EvaluationPromptType, PromptVersionStatus } from "@/types";

function getVersionBadge(status: PromptVersionStatus): { label: string; variant: BadgeVariant } {
  switch (status) {
    case "APPROVED":
      return { label: "Approved", variant: "success" };
    case "DRAFT":
      return { label: "Draft", variant: "warning" };
    case "ARCHIVED":
      return { label: "Archived", variant: "neutral" };
  }
}

function getVerdictBadge(verdict: PromptTestOutput["verdict"]): {
  label: string;
  variant: BadgeVariant;
} {
  switch (verdict) {
    case "strong_fit":
      return { label: "Strong Fit", variant: "success" };
    case "moderate_fit":
      return { label: "Moderate Fit", variant: "clay" };
    case "weak_fit":
      return { label: "Weak Fit", variant: "warning" };
    case "not_fit":
      return { label: "Not Fit", variant: "danger" };
    case "uncertain":
      return { label: "Uncertain", variant: "neutral" };
  }
}

export function PromptStudioWorkspace({
  initialState,
  geminiConfigured,
}: {
  initialState: CampaignPromptStudioState;
  geminiConfigured: boolean;
}) {
  const router = useRouter();
  const { pushToast } = useToast();

  const [state, setState] = React.useState<CampaignPromptStudioState>(initialState);
  const [activeType, setActiveType] = React.useState<EvaluationPromptType>("COMPANY_FIT");
  const [selectedVersionIds, setSelectedVersionIds] = React.useState<
    Partial<Record<EvaluationPromptType, string>>
  >({});

  const activePrompt = state.prompts.find((p) => p.promptType === activeType) ?? null;
  const activeVersions = activePrompt?.versions ?? [];
  const selectedVersionId =
    selectedVersionIds[activeType] ??
    activePrompt?.activeVersionId ??
    activeVersions[0]?.id ??
    null;
  const selectedVersion: PromptVersionItem | null =
    activeVersions.find((v) => v.id === selectedVersionId) ?? activeVersions[0] ?? null;

  const [editorName, setEditorName] = React.useState(selectedVersion?.name ?? "");
  const [editorContent, setEditorContent] = React.useState(selectedVersion?.content ?? "");
  const [compareVersionId, setCompareVersionId] = React.useState<string | null>(null);

  const [generating, setGenerating] = React.useState(false);
  const [savingVersion, setSavingVersion] = React.useState(false);
  const [approvingVersion, setApprovingVersion] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [errorBanner, setErrorBanner] = React.useState<string | null>(null);

  // Playground inputs (separate state for company-fit vs title-fit)
  const [companySample, setCompanySample] = React.useState({
    companyName: "",
    website: "",
    description: "",
    industry: "",
    employeeCount: "",
    geography: "",
  });

  const [titleSample, setTitleSample] = React.useState({
    personName: "",
    jobTitle: "",
    department: "",
    company: "",
    professionalContext: "",
  });

  const [latestTestResult, setLatestTestResult] = React.useState<PromptTestRunItem | null>(
    initialState.recentTestRuns[0] ?? null
  );

  const syncEditorToVersion = (version: PromptVersionItem | null) => {
    setEditorName(version?.name ?? "");
    setEditorContent(version?.content ?? "");
    setCompareVersionId(null);
  };

  const handleSelectType = (nextType: EvaluationPromptType) => {
    setActiveType(nextType);
    setErrorBanner(null);
    const nextPrompt = state.prompts.find((p) => p.promptType === nextType);
    const targetId =
      selectedVersionIds[nextType] ?? nextPrompt?.activeVersionId ?? nextPrompt?.versions[0]?.id;
    const nextVersion =
      nextPrompt?.versions.find((v) => v.id === targetId) ?? nextPrompt?.versions[0] ?? null;
    syncEditorToVersion(nextVersion);
  };

  const handleSelectVersion = (version: PromptVersionItem) => {
    setSelectedVersionIds((prev) => ({ ...prev, [activeType]: version.id }));
    syncEditorToVersion(version);
  };

  const refreshState = async (selectPromptType?: EvaluationPromptType) => {
    const res = await fetch(`/api/campaigns/${state.campaignId}/prompts`, { cache: "no-store" });
    const payload = (await res.json()) as {
      ok: boolean;
      data?: CampaignPromptStudioState;
    };
    if (res.ok && payload.ok && payload.data) {
      setState(payload.data);
      const targetType = selectPromptType ?? activeType;
      const targetPrompt = payload.data.prompts.find((p) => p.promptType === targetType);
      const latestVer = targetPrompt?.versions[0] ?? null;
      if (latestVer) {
        setSelectedVersionIds((prev) => ({ ...prev, [targetType]: latestVer.id }));
        syncEditorToVersion(latestVer);
      }
      router.refresh();
    }
  };

  async function handleGenerate(promptTypes?: EvaluationPromptType[]) {
    setErrorBanner(null);
    setGenerating(true);
    try {
      const res = await fetch(`/api/campaigns/${state.campaignId}/prompts/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(promptTypes ? { promptTypes } : {}),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: CampaignPromptStudioState;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Prompt generation failed.");
        setGenerating(false);
        return;
      }

      setState(payload.data);
      const nextPrompt = payload.data.prompts.find((p) => p.promptType === activeType);
      const newest = nextPrompt?.versions[0] ?? null;
      if (newest) {
        setSelectedVersionIds((prev) => ({ ...prev, [activeType]: newest.id }));
        syncEditorToVersion(newest);
      }
      router.refresh();
      pushToast({
        variant: "success",
        title: "Prompts generated",
        description: "New AI-drafted prompt version(s) created from your approved ICP.",
      });
    } catch {
      setErrorBanner("Network error while generating prompts.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveNewVersion() {
    if (!activePrompt) return;
    setErrorBanner(null);
    setSavingVersion(true);
    try {
      const res = await fetch(
        `/api/campaigns/${state.campaignId}/prompts/${activePrompt.id}/versions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editorName,
            content: editorContent,
          }),
        }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: { version: PromptVersionItem };
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Unable to save new prompt version.");
        setSavingVersion(false);
        return;
      }
      await refreshState(activeType);
      pushToast({
        variant: "success",
        title: `Saved version v${payload.data.version.version}`,
        description: "New draft version created without altering earlier versions.",
      });
    } catch {
      setErrorBanner("Network error while saving prompt version.");
    } finally {
      setSavingVersion(false);
    }
  }

  async function handleRestoreVersion(versionId: string) {
    if (!activePrompt) return;
    setErrorBanner(null);
    setSavingVersion(true);
    try {
      const res = await fetch(
        `/api/campaigns/${state.campaignId}/prompts/${activePrompt.id}/versions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ restoreFromVersionId: versionId }),
        }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: { version: PromptVersionItem };
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Failed to restore version.");
        setSavingVersion(false);
        return;
      }
      await refreshState(activeType);
      pushToast({
        variant: "success",
        title: `Restored as v${payload.data.version.version}`,
        description: `Created a new editable draft from v${payload.data.version.restoredFromVersion}.`,
      });
    } catch {
      setErrorBanner("Network error while restoring prompt version.");
    } finally {
      setSavingVersion(false);
    }
  }

  async function handleApproveVersion() {
    if (!activePrompt || !selectedVersion) return;
    setErrorBanner(null);
    setApprovingVersion(true);
    try {
      const res = await fetch(
        `/api/campaigns/${state.campaignId}/prompts/${activePrompt.id}/approve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ versionId: selectedVersion.id }),
        }
      );
      const payload = (await res.json()) as {
        ok: boolean;
        data?: { version: PromptVersionItem };
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Unable to approve prompt version.");
        setApprovingVersion(false);
        return;
      }
      await refreshState(activeType);
      setSelectedVersionIds((prev) => ({ ...prev, [activeType]: payload.data!.version.id }));
      syncEditorToVersion(payload.data.version);
      pushToast({
        variant: "success",
        title: `Approved v${payload.data.version.version}`,
        description: "This prompt version is now active and locked against silent edits.",
      });
    } catch {
      setErrorBanner("Network error while approving prompt version.");
    } finally {
      setApprovingVersion(false);
    }
  }

  async function handleRunTest(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedVersion) return;
    setErrorBanner(null);
    setTesting(true);

    try {
      const samplePayload = activeType === "COMPANY_FIT" ? companySample : titleSample;
      const res = await fetch(`/api/campaigns/${state.campaignId}/prompts/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evaluationPromptVersionId: selectedVersion.id,
          input: samplePayload,
        }),
      });

      const payload = (await res.json()) as {
        ok: boolean;
        data?: { testRun: PromptTestRunItem };
        error?: { message: string };
      };

      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Prompt playground test failed.");
        setTesting(false);
        return;
      }

      setLatestTestResult(payload.data.testRun);
      await refreshState(activeType);
      pushToast({
        variant: "success",
        title: `Playground test complete (v${payload.data.testRun.promptVersionNumber})`,
        description: "Structured evaluation result recorded below.",
      });
    } catch {
      setErrorBanner("Network error while executing prompt test.");
    } finally {
      setTesting(false);
    }
  }

  const compareVersion = compareVersionId
    ? (activeVersions.find((v) => v.id === compareVersionId) ?? null)
    : null;
  const hasUnsavedChanges =
    Boolean(selectedVersion) &&
    (editorContent !== selectedVersion?.content || editorName !== selectedVersion?.name);

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link
          href={`/campaigns/${state.campaignId}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Campaign Overview
        </Link>

        <PageHeader
          eyebrow={state.campaignName}
          title="AI Prompt Studio"
          description="Generate, version, approve, and test Company-Fit and Title-Fit evaluation prompts derived strictly from your approved ICP."
          actions={
            <Button
              size="sm"
              loading={generating}
              disabled={!state.icpApproved || !geminiConfigured || generating}
              onClick={() => handleGenerate()}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {state.prompts.length > 0 ? "Generate New AI Drafts" : "Generate Fit Prompts"}
            </Button>
          }
        />

        <CampaignSubnav campaignId={state.campaignId} activeTab="prompts" />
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
              Add `GEMINI_API_KEY` to generate new AI prompts or execute playground tests. Existing
              prompt versions can still be reviewed and edited.
            </p>
          </div>
        </div>
      )}

      {!state.icpApproved && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1 text-[var(--status-warning)]">
            <p className="text-sm font-medium">Approved ICP required before prompt generation</p>
            <p className="text-xs opacity-90">
              Current ICP status: <span className="font-mono">{state.icpStatus}</span>. Review and
              approve your ICP Intelligence profile first so prompts reflect verified criteria.
            </p>
          </div>
          <Link
            href={`/campaigns/${state.campaignId}/intelligence`}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
          >
            Review ICP Intelligence
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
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

      {/* Prompt Type Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1">
          {(["COMPANY_FIT", "TITLE_FIT"] as const).map((type) => {
            const promptRecord = state.prompts.find((p) => p.promptType === type);
            const hasApproved = promptRecord?.versions.some((v) => v.status === "APPROVED");
            const active = activeType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => handleSelectType(type)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-[var(--radius-md)] px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  active
                    ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                )}
              >
                <span>{type === "COMPANY_FIT" ? "Company Fit Prompt" : "Title Fit Prompt"}</span>
                {hasApproved && (
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-[var(--status-success)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {state.icpApproved && geminiConfigured && (
          <Button
            variant="outline"
            size="sm"
            loading={generating}
            onClick={() => handleGenerate([activeType])}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Regenerate {activeType === "COMPANY_FIT" ? "Company Fit" : "Title Fit"}
          </Button>
        )}
      </div>

      {/* Editor + Version History */}
      {!selectedVersion ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {activeType === "COMPANY_FIT" ? "Company Fit Prompt" : "Title Fit Prompt"} Not
              Generated Yet
            </CardTitle>
            <CardDescription>
              {state.icpApproved
                ? "Click Generate Fit Prompts above to synthesize tailored evaluation criteria from your approved ICP."
                : "Approve your ICP Intelligence profile first to unlock prompt generation."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Prompt Editor */}
          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>
                    {activeType === "COMPANY_FIT" ? "Company Fit Editor" : "Title Fit Editor"}
                  </CardTitle>
                  <Badge variant="neutral" className="font-mono">
                    v{selectedVersion.version}
                  </Badge>
                  <Badge variant={getVersionBadge(selectedVersion.status).variant} dot>
                    {getVersionBadge(selectedVersion.status).label}
                  </Badge>
                </div>
                <CardDescription>
                  Source: {selectedVersion.generationSource.replace("_", " ")} · Updated{" "}
                  {new Date(selectedVersion.updatedAt).toLocaleString()}
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {selectedVersion.status === "APPROVED" && (
                <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)]/60 px-3.5 py-2.5 text-xs text-[var(--status-success)]">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Approved versions are immutable for audit traceability. Editing below and saving
                    creates a new Draft version.
                  </span>
                </div>
              )}

              <FormField label="Prompt Name" htmlFor="prompt-name-input">
                <Input
                  id="prompt-name-input"
                  value={editorName}
                  onChange={(e) => setEditorName(e.target.value)}
                />
              </FormField>

              <FormField
                label="Prompt Content"
                htmlFor="prompt-content-editor"
                hint="Clear, structured instructions evaluated against company or title attributes."
              >
                <Textarea
                  id="prompt-content-editor"
                  value={editorContent}
                  onChange={(e) => setEditorContent(e.target.value)}
                  className="min-h-[300px] font-mono text-xs leading-relaxed"
                />
              </FormField>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                <span className="font-mono text-xs text-[var(--ink-muted)]">
                  {editorContent.length.toLocaleString()} characters
                  {hasUnsavedChanges ? " · Unsaved edits" : ""}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    loading={savingVersion}
                    disabled={editorContent.trim().length < 20}
                    onClick={handleSaveNewVersion}
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    Save as New Version
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={approvingVersion}
                    disabled={selectedVersion.status === "APPROVED" || hasUnsavedChanges}
                    onClick={handleApproveVersion}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {selectedVersion.status === "APPROVED" ? "Approved" : "Approve Version"}
                  </Button>
                </div>
              </div>

              {compareVersion && (
                <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[var(--ink-primary)]">
                      Comparing Editor vs v{compareVersion.version} ({compareVersion.status})
                    </p>
                    <Button variant="ghost" size="sm" onClick={() => setCompareVersionId(null)}>
                      Close Compare
                    </Button>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-[var(--ink-muted)]">
                        Historical v{compareVersion.version}
                      </p>
                      <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                        {compareVersion.content}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-[var(--ink-muted)]">
                        Current Editor
                      </p>
                      <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] text-[var(--ink-primary)]">
                        {editorContent}
                      </pre>
                    </div>
                  </div>
                </div>
              )}

              {/* Structured Configuration Breakdown */}
              {Object.keys(selectedVersion.structuredConfiguration).length > 0 && (
                <details className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5">
                  <summary className="cursor-pointer text-xs font-semibold text-[var(--ink-secondary)]">
                    Structured Prompt Configuration Metadata
                  </summary>
                  <pre className="mt-3 max-h-60 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-[var(--ink-muted)]">
                    {JSON.stringify(selectedVersion.structuredConfiguration, null, 2)}
                  </pre>
                </details>
              )}
            </CardContent>
          </Card>

          {/* Version History */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <CardTitle>Version History</CardTitle>
              </div>
              <CardDescription>
                Complete immutable history. Compare or restore any prior version.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {activeVersions.map((ver) => {
                const isSelected = ver.id === selectedVersion.id;
                const verBadge = getVersionBadge(ver.status);
                return (
                  <div
                    key={ver.id}
                    className={cn(
                      "space-y-2 rounded-[var(--radius-lg)] border p-3 transition-colors",
                      isSelected
                        ? "border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)]/35"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectVersion(ver)}
                        className="flex items-center gap-2 text-left cursor-pointer"
                      >
                        <span className="font-mono text-xs font-semibold text-[var(--ink-primary)]">
                          v{ver.version}
                        </span>
                        <Badge variant={verBadge.variant} dot>
                          {verBadge.label}
                        </Badge>
                      </button>
                      <span className="text-[11px] text-[var(--ink-muted)]">
                        {new Date(ver.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="truncate text-xs text-[var(--ink-secondary)]">{ver.name}</p>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      {ver.generationSource.replace("_", " ")}
                      {ver.restoredFromVersion ? ` (from v${ver.restoredFromVersion})` : ""}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => setCompareVersionId(ver.id)}
                      >
                        <GitCompare className="h-3 w-3" aria-hidden="true" />
                        Compare
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-[11px]"
                        disabled={savingVersion}
                        onClick={() => handleRestoreVersion(ver.id)}
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        Restore
                      </Button>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Prompt Testing Playground */}
      {selectedVersion && (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                <CardTitle>Prompt Testing Playground</CardTitle>
              </div>
              <CardDescription>
                Tests execute Gemini against your supplied sample only (no web research or
                independent verification). Testing{" "}
                <span className="font-mono font-medium text-[var(--ink-primary)]">
                  {activeType === "COMPANY_FIT" ? "Company Fit" : "Title Fit"} v
                  {selectedVersion.version}
                </span>
                .
              </CardDescription>
            </div>
            <Badge variant="honey">TEST RESULTS</Badge>
          </CardHeader>
          <CardContent className="grid gap-6 lg:grid-cols-2">
            <form onSubmit={handleRunTest} className="space-y-3.5">
              {activeType === "COMPANY_FIT" ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="Company Name" htmlFor="test-company-name" required>
                      <Input
                        id="test-company-name"
                        value={companySample.companyName}
                        placeholder="e.g. Acme Payments Inc."
                        onChange={(e) =>
                          setCompanySample({ ...companySample, companyName: e.target.value })
                        }
                      />
                    </FormField>
                    <FormField label="Website" htmlFor="test-company-website">
                      <Input
                        id="test-company-website"
                        value={companySample.website}
                        placeholder="e.g. https://acmepayments.com"
                        onChange={(e) =>
                          setCompanySample({ ...companySample, website: e.target.value })
                        }
                      />
                    </FormField>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <FormField label="Industry" htmlFor="test-company-industry">
                      <Input
                        id="test-company-industry"
                        value={companySample.industry}
                        placeholder="FinTech"
                        onChange={(e) =>
                          setCompanySample({ ...companySample, industry: e.target.value })
                        }
                      />
                    </FormField>
                    <FormField label="Employees" htmlFor="test-company-emp">
                      <Input
                        id="test-company-emp"
                        value={companySample.employeeCount}
                        placeholder="180"
                        onChange={(e) =>
                          setCompanySample({ ...companySample, employeeCount: e.target.value })
                        }
                      />
                    </FormField>
                    <FormField label="Geography" htmlFor="test-company-geo">
                      <Input
                        id="test-company-geo"
                        value={companySample.geography}
                        placeholder="United States"
                        onChange={(e) =>
                          setCompanySample({ ...companySample, geography: e.target.value })
                        }
                      />
                    </FormField>
                  </div>
                  <FormField label="Company Description" htmlFor="test-company-desc">
                    <Textarea
                      id="test-company-desc"
                      value={companySample.description}
                      placeholder="Describe what the sample company builds or sells..."
                      onChange={(e) =>
                        setCompanySample({ ...companySample, description: e.target.value })
                      }
                      className="min-h-[84px]"
                    />
                  </FormField>
                </>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="Person Name" htmlFor="test-person-name">
                      <Input
                        id="test-person-name"
                        value={titleSample.personName}
                        placeholder="e.g. Jordan Taylor"
                        onChange={(e) =>
                          setTitleSample({ ...titleSample, personName: e.target.value })
                        }
                      />
                    </FormField>
                    <FormField label="Job Title" htmlFor="test-job-title" required>
                      <Input
                        id="test-job-title"
                        value={titleSample.jobTitle}
                        placeholder="e.g. VP of Revenue Operations"
                        onChange={(e) =>
                          setTitleSample({ ...titleSample, jobTitle: e.target.value })
                        }
                      />
                    </FormField>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="Department" htmlFor="test-department">
                      <Input
                        id="test-department"
                        value={titleSample.department}
                        placeholder="Revenue Operations"
                        onChange={(e) =>
                          setTitleSample({ ...titleSample, department: e.target.value })
                        }
                      />
                    </FormField>
                    <FormField label="Company" htmlFor="test-title-company">
                      <Input
                        id="test-title-company"
                        value={titleSample.company}
                        placeholder="Acme Payments Inc."
                        onChange={(e) =>
                          setTitleSample({ ...titleSample, company: e.target.value })
                        }
                      />
                    </FormField>
                  </div>
                  <FormField label="Professional Context" htmlFor="test-title-context">
                    <Textarea
                      id="test-title-context"
                      value={titleSample.professionalContext}
                      placeholder="Optional role scope, team size, or LinkedIn headline..."
                      onChange={(e) =>
                        setTitleSample({ ...titleSample, professionalContext: e.target.value })
                      }
                      className="min-h-[84px]"
                    />
                  </FormField>
                </>
              )}

              <Button
                type="submit"
                loading={testing}
                disabled={
                  !geminiConfigured ||
                  testing ||
                  (activeType === "COMPANY_FIT"
                    ? !companySample.companyName.trim()
                    : !titleSample.jobTitle.trim())
                }
              >
                <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                Run Playground Test (v{selectedVersion.version})
              </Button>
            </form>

            {/* Latest Test Output */}
            <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              {!latestTestResult || !latestTestResult.output ? (
                <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center">
                  <p className="text-sm font-medium text-[var(--ink-primary)]">
                    No playground test result selected
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-[var(--ink-muted)]">
                    Enter sample company or decision-maker fields and run a test to inspect AI
                    reasoning, evidence, uncertainty, and prompt refinement suggestions.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
                    <div className="flex items-center gap-2">
                      <Badge variant="honey">TEST RESULT</Badge>
                      <Badge variant={getVerdictBadge(latestTestResult.output.verdict).variant}>
                        {getVerdictBadge(latestTestResult.output.verdict).label}
                      </Badge>
                      <Badge variant="neutral">
                        Confidence: {latestTestResult.output.confidence}
                      </Badge>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      Tested v{latestTestResult.promptVersionNumber} · {latestTestResult.model}
                    </span>
                  </div>

                  <div>
                    <p className="font-semibold text-[var(--ink-primary)]">Reasoning Summary</p>
                    <p className="mt-0.5 text-[var(--ink-secondary)] leading-relaxed">
                      {latestTestResult.output.reasoningSummary}
                    </p>
                  </div>

                  {latestTestResult.output.supportingEvidence.length > 0 && (
                    <div>
                      <p className="font-semibold text-[var(--ink-primary)]">Supporting Evidence</p>
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[var(--ink-secondary)]">
                        {latestTestResult.output.supportingEvidence.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {latestTestResult.output.missingInformation.length > 0 && (
                    <div>
                      <p className="font-semibold text-[var(--ink-primary)]">Missing Information</p>
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[var(--ink-muted)]">
                        {latestTestResult.output.missingInformation.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <p className="font-semibold text-[var(--ink-primary)]">Uncertainty</p>
                    <p className="mt-0.5 text-[var(--ink-muted)]">
                      {latestTestResult.output.uncertaintyNotes}
                    </p>
                  </div>

                  {latestTestResult.output.suggestedPromptImprovements.length > 0 && (
                    <div>
                      <p className="font-semibold text-[var(--ink-primary)]">
                        Suggested Prompt Improvements
                      </p>
                      <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[var(--ink-secondary)]">
                        {latestTestResult.output.suggestedPromptImprovements.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Historical Test Runs Audit List */}
      {state.recentTestRuns.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recent Playground Test Runs</CardTitle>
            <CardDescription>
              Historical test outputs remain pinned to the exact prompt version tested.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {state.recentTestRuns.map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => setLatestTestResult(run)}
                className="flex w-full flex-col gap-1 px-6 py-3 text-left transition-colors hover:bg-[var(--bg-subtle)]/40 sm:flex-row sm:items-center sm:justify-between cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="honey">TEST RESULT</Badge>
                  <span className="font-mono font-semibold text-[var(--ink-primary)]">
                    {run.promptType === "COMPANY_FIT" ? "Company Fit" : "Title Fit"} v
                    {run.promptVersionNumber}
                  </span>
                  {run.output && (
                    <Badge variant={getVerdictBadge(run.output.verdict).variant}>
                      {getVerdictBadge(run.output.verdict).label}
                    </Badge>
                  )}
                  {run.status === "FAILED" && <Badge variant="danger">Failed</Badge>}
                </div>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  {new Date(run.createdAt).toLocaleString()}
                </span>
              </button>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
