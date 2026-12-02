"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Sparkles,
  Trash2,
  X,
  GitCompare,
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
import type { CampaignIntelligenceState } from "@/features/intelligence/server/intelligence-service";
import type { IcpBuyerPersona, IcpProfile } from "@/lib/ai/schemas/icp-schema";
import type { IcpAnalysisStatus } from "@/types";

function getAnalysisBadge(status: IcpAnalysisStatus): {
  label: string;
  variant: BadgeVariant;
} {
  switch (status) {
    case "NOT_STARTED":
      return { label: "Not Started", variant: "neutral" };
    case "PROCESSING":
      return { label: "Analyzing", variant: "info" };
    case "REVIEW_REQUIRED":
      return { label: "Review Required", variant: "warning" };
    case "APPROVED":
      return { label: "Approved", variant: "success" };
    case "FAILED":
      return { label: "Failed", variant: "danger" };
  }
}

function StringListEditor({
  id,
  label,
  items,
  placeholder,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  items: string[];
  placeholder: string;
  disabled?: boolean;
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = React.useState("");

  const addItem = () => {
    const cleaned = draft.trim();
    if (!cleaned) return;
    if (!items.includes(cleaned)) {
      onChange([...items, cleaned]);
    }
    setDraft("");
  };

  return (
    <div className="space-y-2">
      <label
        htmlFor={id}
        className="block text-xs font-medium tracking-wide text-[var(--ink-secondary)]"
      >
        {label}
      </label>

      {items.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {items.map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--ink-primary)]"
            >
              <span>{item}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => onChange(items.filter((_, i) => i !== idx))}
                  aria-label={`Remove ${item}`}
                  className="rounded-full p-0.5 text-[var(--ink-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs italic text-[var(--ink-subtle)]">None specified</p>
      )}

      {!disabled && (
        <div className="flex items-center gap-2">
          <Input
            id={id}
            value={draft}
            placeholder={placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addItem();
              }
            }}
            className="h-8 text-xs"
          />
          <Button type="button" variant="outline" size="sm" onClick={addItem}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add
          </Button>
        </div>
      )}
    </div>
  );
}

function createEmptyPersona(): IcpBuyerPersona {
  return {
    personaName: "",
    jobTitles: [],
    seniority: null,
    department: null,
    decisionMakingAuthority: "unspecified",
    buyingInfluence: null,
    responsibilities: [],
    productRelevance: "",
  };
}

export function IcpIntelligenceWorkspace({
  initialState,
  geminiConfigured,
}: {
  initialState: CampaignIntelligenceState;
  geminiConfigured: boolean;
}) {
  const router = useRouter();
  const { pushToast } = useToast();

  const [state, setState] = React.useState<CampaignIntelligenceState>(initialState);
  const [workingProfile, setWorkingProfile] = React.useState<IcpProfile | null>(
    initialState.analysis?.editedProfile ??
      initialState.analysis?.approvedProfile ??
      initialState.analysis?.structuredExtraction ??
      null
  );
  const [analyzing, setAnalyzing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [approving, setApproving] = React.useState(false);
  const [errorBanner, setErrorBanner] = React.useState<string | null>(null);
  const [showCompare, setShowCompare] = React.useState(false);

  const syncFromState = React.useCallback((nextState: CampaignIntelligenceState) => {
    setState(nextState);
    const resolvedProfile =
      nextState.analysis?.editedProfile ??
      nextState.analysis?.approvedProfile ??
      nextState.analysis?.structuredExtraction ??
      null;
    setWorkingProfile(resolvedProfile);
  }, []);

  async function handleAnalyze(force = false) {
    setErrorBanner(null);
    setAnalyzing(true);
    try {
      const res = await fetch(`/api/campaigns/${state.campaignId}/intelligence/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });

      const payload = (await res.json()) as {
        ok: boolean;
        data?: { state: CampaignIntelligenceState; cached: boolean };
        error?: { message: string };
      };

      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Failed to analyze ICP document.");
        setAnalyzing(false);
        return;
      }

      syncFromState(payload.data.state);
      router.refresh();
      pushToast({
        variant: "success",
        title: payload.data.cached ? "Loaded existing ICP analysis" : "ICP extraction complete",
        description: "Review extracted criteria and gaps below before approving for Prompt Studio.",
      });
    } catch {
      setErrorBanner("Network error while executing Gemini ICP analysis.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSaveDraft() {
    if (!workingProfile) return;
    setErrorBanner(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${state.campaignId}/intelligence`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: workingProfile }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: CampaignIntelligenceState;
        error?: { message: string };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(payload.error?.message ?? "Unable to save ICP draft.");
        setSaving(false);
        return;
      }
      syncFromState(payload.data);
      router.refresh();
      pushToast({
        variant: "success",
        title: "ICP edits saved",
        description: "Working draft updated. Approve the ICP when ready to generate prompts.",
      });
    } catch {
      setErrorBanner("Network error while saving ICP changes.");
    } finally {
      setSaving(false);
    }
  }

  async function handleApprove() {
    if (!workingProfile) return;
    setErrorBanner(null);
    setApproving(true);
    try {
      const res = await fetch(`/api/campaigns/${state.campaignId}/intelligence/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: workingProfile }),
      });
      const payload = (await res.json()) as {
        ok: boolean;
        data?: CampaignIntelligenceState;
        error?: { message: string; fieldErrors?: Record<string, string> };
      };
      if (!res.ok || !payload.ok || !payload.data) {
        setErrorBanner(
          payload.error?.fieldErrors?.requirements ??
            payload.error?.message ??
            "Cannot approve incomplete ICP."
        );
        setApproving(false);
        return;
      }
      syncFromState(payload.data);
      router.refresh();
      pushToast({
        variant: "success",
        title: "ICP profile approved",
        description: "You can now generate Company-Fit and Title-Fit prompts in Prompt Studio.",
      });
    } catch {
      setErrorBanner("Network error while approving ICP.");
    } finally {
      setApproving(false);
    }
  }

  const analysisStatus: IcpAnalysisStatus = state.analysis?.status ?? "NOT_STARTED";
  const statusBadge = getAnalysisBadge(analysisStatus);
  const canAnalyze =
    geminiConfigured && state.icpDocument?.extractionStatus === "EXTRACTED" && !analyzing;
  const aiBaseline = state.analysis?.structuredExtraction ?? null;
  const hasDifferences =
    Boolean(aiBaseline && workingProfile) &&
    JSON.stringify(aiBaseline) !== JSON.stringify(workingProfile);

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
          title="ICP Intelligence"
          description="Extract structured company criteria, buyer personas, disqualifiers, and explicit gaps from your ICP PDF, then edit and approve before generating evaluation prompts."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={statusBadge.variant} dot>
                {statusBadge.label}
              </Badge>
              <Button
                variant={state.analysis?.structuredExtraction ? "outline" : "primary"}
                size="sm"
                loading={analyzing}
                disabled={!canAnalyze}
                onClick={() => handleAnalyze(Boolean(state.analysis?.structuredExtraction))}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {state.analysis?.structuredExtraction ? "Re-analyze ICP" : "Analyze ICP"}
              </Button>
            </div>
          }
        />

        <CampaignSubnav campaignId={state.campaignId} activeTab="intelligence" />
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
              Add `GEMINI_API_KEY` to your server environment to analyze uploaded ICP PDFs.
            </p>
          </div>
        </div>
      )}

      {(!state.icpDocument || state.icpDocument.extractionStatus !== "EXTRACTED") && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1">
            <p className="text-sm font-medium text-[var(--ink-primary)]">
              {!state.icpDocument
                ? "Upload an ICP PDF first"
                : "Uploaded ICP PDF has no extractable text"}
            </p>
            <p className="text-xs text-[var(--ink-muted)]">
              {state.icpDocument?.errorMessage ??
                "Return to Overview & Ingestion to upload a digital ICP PDF before running AI extraction."}
            </p>
          </div>
          <Link
            href={`/campaigns/${state.campaignId}`}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
          >
            Go to Ingestion
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {(errorBanner || state.analysis?.errorMessage) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger)]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorBanner ?? state.analysis?.errorMessage}</span>
        </div>
      )}

      {!workingProfile ? (
        <Card>
          <CardHeader>
            <CardTitle>Ready for AI ICP Analysis</CardTitle>
            <CardDescription>
              {state.icpDocument?.extractionStatus === "EXTRACTED"
                ? `Source document "${state.icpDocument.fileName}" (${state.icpDocument.characterCount.toLocaleString()} chars) is ready for structured extraction.`
                : "Upload an extractable ICP PDF on the Overview tab to begin."}
            </CardDescription>
          </CardHeader>
          <CardContent className="text-xs text-[var(--ink-muted)]">
            Roister extracts structured company criteria, positive/negative signals, buyer personas,
            and explicit information gaps without inventing missing facts.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Approval & Comparison Action Bar */}
          <div className="flex flex-col gap-3 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-4 shadow-[var(--shadow-xs)] sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-[var(--ink-primary)]">
                  {analysisStatus === "APPROVED"
                    ? "Approved ICP Profile Active"
                    : "Review & Approve ICP Criteria"}
                </p>
                {hasDifferences && <Badge variant="clay">Edited vs AI Extraction</Badge>}
                {state.analysis?.model && (
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    Model: {state.analysis.model}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                {analysisStatus === "APPROVED" && state.analysis?.approvedAt
                  ? `Approved on ${new Date(state.analysis.approvedAt).toLocaleString()}. Saving new edits moves status back to Review Required until re-approved.`
                  : "Verify extracted criteria, resolve gaps, and approve before generating evaluation prompts."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {aiBaseline && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowCompare((prev) => !prev)}
                >
                  <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                  {showCompare ? "Hide AI Baseline" : "Compare AI Original"}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={saving}
                onClick={handleSaveDraft}
              >
                Save Draft
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={approving}
                onClick={handleApprove}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Approve ICP
              </Button>
              {analysisStatus === "APPROVED" && (
                <Link
                  href={`/campaigns/${state.campaignId}/prompts`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--accent-primary)]/30 bg-[var(--accent-primary-soft)] px-3 text-xs font-medium text-[var(--accent-primary-hover)] hover:opacity-90"
                >
                  Open Prompt Studio
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          {showCompare && aiBaseline && (
            <Card>
              <CardHeader>
                <CardTitle>AI Extraction Baseline vs Current Working Profile</CardTitle>
                <CardDescription>
                  Original structured output from Gemini preserved for side-by-side comparison.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--ink-muted)]">
                    Original AI Extraction
                  </p>
                  <pre className="max-h-72 overflow-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono text-[11px] text-[var(--ink-secondary)]">
                    {JSON.stringify(aiBaseline, null, 2)}
                  </pre>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--ink-muted)]">
                    Current Working / Approved Profile
                  </p>
                  <pre className="max-h-72 overflow-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono text-[11px] text-[var(--ink-primary)]">
                    {JSON.stringify(workingProfile, null, 2)}
                  </pre>
                </div>
              </CardContent>
            </Card>
          )}

          {/* 1. Company Profile + 2. Industries & Geography + 3. Size & Revenue */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>1. Company Profile</CardTitle>
                <CardDescription>
                  Product context, preferred company models, maturity, and technologies.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <FormField label="ICP Summary" htmlFor="icp-summary" required>
                  <Textarea
                    id="icp-summary"
                    value={workingProfile.companyProfile.summary}
                    onChange={(e) =>
                      setWorkingProfile({
                        ...workingProfile,
                        companyProfile: {
                          ...workingProfile.companyProfile,
                          summary: e.target.value,
                        },
                      })
                    }
                    className="min-h-[88px]"
                  />
                </FormField>

                <StringListEditor
                  id="icp-company-types"
                  label="Preferred Company Types"
                  items={workingProfile.companyProfile.preferredCompanyTypes}
                  placeholder="e.g. B2B SaaS, Marketplace"
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companyProfile: {
                        ...workingProfile.companyProfile,
                        preferredCompanyTypes: next,
                      },
                    })
                  }
                />

                <StringListEditor
                  id="icp-business-models"
                  label="Business Models"
                  items={workingProfile.companyProfile.businessModels}
                  placeholder="e.g. Subscription, Usage-based"
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companyProfile: {
                        ...workingProfile.companyProfile,
                        businessModels: next,
                      },
                    })
                  }
                />

                <StringListEditor
                  id="icp-maturity"
                  label="Preferred Maturity"
                  items={workingProfile.companyProfile.preferredMaturity}
                  placeholder="e.g. Series B+, Mid-Market"
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companyProfile: {
                        ...workingProfile.companyProfile,
                        preferredMaturity: next,
                      },
                    })
                  }
                />

                <StringListEditor
                  id="icp-tech"
                  label="Technologies & Platforms"
                  items={workingProfile.companyProfile.technologiesOrPlatforms}
                  placeholder="e.g. Salesforce, Snowflake"
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companyProfile: {
                        ...workingProfile.companyProfile,
                        technologiesOrPlatforms: next,
                      },
                    })
                  }
                />
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>2. Industries & Geography</CardTitle>
                  <CardDescription>
                    Target verticals and geographic markets supported by the ICP.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <StringListEditor
                    id="icp-industries"
                    label="Target Industries"
                    items={workingProfile.companyProfile.targetIndustries}
                    placeholder="e.g. FinTech, Healthcare Software"
                    onChange={(next) =>
                      setWorkingProfile({
                        ...workingProfile,
                        companyProfile: {
                          ...workingProfile.companyProfile,
                          targetIndustries: next,
                        },
                      })
                    }
                  />
                  <StringListEditor
                    id="icp-geography"
                    label="Target Geographies"
                    items={workingProfile.companyProfile.geography}
                    placeholder="e.g. United States, Canada, UK"
                    onChange={(next) =>
                      setWorkingProfile({
                        ...workingProfile,
                        companyProfile: {
                          ...workingProfile.companyProfile,
                          geography: next,
                        },
                      })
                    }
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>3. Company Size & Revenue</CardTitle>
                  <CardDescription>
                    Headcount and revenue bands specified in the document.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Company Size Label" htmlFor="icp-size-label">
                    <Input
                      id="icp-size-label"
                      value={workingProfile.companyProfile.companySize ?? ""}
                      placeholder="e.g. Mid-Market (50–500)"
                      onChange={(e) =>
                        setWorkingProfile({
                          ...workingProfile,
                          companyProfile: {
                            ...workingProfile.companyProfile,
                            companySize: e.target.value.trim() || null,
                          },
                        })
                      }
                    />
                  </FormField>
                  <FormField label="Employee Range Label" htmlFor="icp-emp-label">
                    <Input
                      id="icp-emp-label"
                      value={workingProfile.companyProfile.employeeCountRange.label ?? ""}
                      placeholder="e.g. 100-1000 employees"
                      onChange={(e) =>
                        setWorkingProfile({
                          ...workingProfile,
                          companyProfile: {
                            ...workingProfile.companyProfile,
                            employeeCountRange: {
                              ...workingProfile.companyProfile.employeeCountRange,
                              label: e.target.value.trim() || null,
                            },
                          },
                        })
                      }
                    />
                  </FormField>
                  <FormField
                    label="Revenue Range"
                    htmlFor="icp-revenue-label"
                    className="sm:col-span-2"
                  >
                    <Input
                      id="icp-revenue-label"
                      value={workingProfile.companyProfile.revenueRange.label ?? ""}
                      placeholder="e.g. $10M–$100M ARR (leave blank if unspecified)"
                      onChange={(e) =>
                        setWorkingProfile({
                          ...workingProfile,
                          companyProfile: {
                            ...workingProfile.companyProfile,
                            revenueRange: {
                              ...workingProfile.companyProfile.revenueRange,
                              label: e.target.value.trim() || null,
                            },
                          },
                        })
                      }
                    />
                  </FormField>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* 4. Positive Signals + 5. Negative Signals */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>4. Positive Signals</CardTitle>
                <CardDescription>
                  Indicators that strengthen account fit during qualification.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <StringListEditor
                  id="pos-strong"
                  label="Strong Prospect Characteristics"
                  items={workingProfile.companySignals.positiveSignals.strongCharacteristics}
                  placeholder="Add characteristic..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companySignals: {
                        ...workingProfile.companySignals,
                        positiveSignals: {
                          ...workingProfile.companySignals.positiveSignals,
                          strongCharacteristics: next,
                        },
                      },
                    })
                  }
                />
                <StringListEditor
                  id="pos-challenges"
                  label="Relevant Business Challenges"
                  items={workingProfile.companySignals.positiveSignals.businessChallenges}
                  placeholder="Add pain point..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companySignals: {
                        ...workingProfile.companySignals,
                        positiveSignals: {
                          ...workingProfile.companySignals.positiveSignals,
                          businessChallenges: next,
                        },
                      },
                    })
                  }
                />
                <StringListEditor
                  id="pos-tech"
                  label="Technology Adoption Indicators"
                  items={workingProfile.companySignals.positiveSignals.technologyIndicators}
                  placeholder="Add technology signal..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companySignals: {
                        ...workingProfile.companySignals,
                        positiveSignals: {
                          ...workingProfile.companySignals.positiveSignals,
                          technologyIndicators: next,
                        },
                      },
                    })
                  }
                />
                <StringListEditor
                  id="pos-growth"
                  label="Growth & Operational Indicators"
                  items={workingProfile.companySignals.positiveSignals.growthIndicators}
                  placeholder="Add growth indicator..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companySignals: {
                        ...workingProfile.companySignals,
                        positiveSignals: {
                          ...workingProfile.companySignals.positiveSignals,
                          growthIndicators: next,
                        },
                      },
                    })
                  }
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>5. Negative Signals & Exclusions</CardTitle>
                <CardDescription>
                  Conditions that disqualify or downgrade an account.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <StringListEditor
                  id="neg-industries"
                  label="Excluded Industries"
                  items={workingProfile.companySignals.negativeSignals.excludedIndustries}
                  placeholder="Add excluded industry..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companySignals: {
                        ...workingProfile.companySignals,
                        negativeSignals: {
                          ...workingProfile.companySignals.negativeSignals,
                          excludedIndustries: next,
                        },
                      },
                    })
                  }
                />
                <StringListEditor
                  id="neg-types"
                  label="Excluded Company Types"
                  items={workingProfile.companySignals.negativeSignals.excludedCompanyTypes}
                  placeholder="Add excluded company type..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companySignals: {
                        ...workingProfile.companySignals,
                        negativeSignals: {
                          ...workingProfile.companySignals.negativeSignals,
                          excludedCompanyTypes: next,
                        },
                      },
                    })
                  }
                />
                <StringListEditor
                  id="neg-size"
                  label="Size Restrictions"
                  items={workingProfile.companySignals.negativeSignals.sizeRestrictions}
                  placeholder="Add size restriction..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companySignals: {
                        ...workingProfile.companySignals,
                        negativeSignals: {
                          ...workingProfile.companySignals.negativeSignals,
                          sizeRestrictions: next,
                        },
                      },
                    })
                  }
                />
                <StringListEditor
                  id="neg-geo"
                  label="Geographic Exclusions"
                  items={workingProfile.companySignals.negativeSignals.geographicExclusions}
                  placeholder="Add excluded geography..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      companySignals: {
                        ...workingProfile.companySignals,
                        negativeSignals: {
                          ...workingProfile.companySignals.negativeSignals,
                          geographicExclusions: next,
                        },
                      },
                    })
                  }
                />
              </CardContent>
            </Card>
          </div>

          {/* 6. Buyer Personas */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle>6. Buyer Personas</CardTitle>
                <CardDescription>
                  Decision-makers, champions, and relevant titles extracted from the ICP.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setWorkingProfile({
                    ...workingProfile,
                    buyerPersonas: [...workingProfile.buyerPersonas, createEmptyPersona()],
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Persona
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {workingProfile.buyerPersonas.length === 0 ? (
                <p className="text-sm text-[var(--ink-muted)]">
                  No buyer personas extracted. Add at least one persona with target job titles
                  before approving.
                </p>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {workingProfile.buyerPersonas.map((persona, idx) => (
                    <div
                      key={idx}
                      className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Input
                          value={persona.personaName}
                          placeholder="Persona name (e.g. VP of Revenue Operations)"
                          onChange={(e) => {
                            const updated = [...workingProfile.buyerPersonas];
                            updated[idx] = { ...persona, personaName: e.target.value };
                            setWorkingProfile({ ...workingProfile, buyerPersonas: updated });
                          }}
                          className="h-8 font-medium"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setWorkingProfile({
                              ...workingProfile,
                              buyerPersonas: workingProfile.buyerPersonas.filter(
                                (_, i) => i !== idx
                              ),
                            })
                          }
                          aria-label="Remove persona"
                          className="rounded p-1.5 text-[var(--ink-muted)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-2">
                        <FormField label="Department" htmlFor={`persona-dept-${idx}`}>
                          <Input
                            id={`persona-dept-${idx}`}
                            value={persona.department ?? ""}
                            placeholder="e.g. Revenue Operations"
                            onChange={(e) => {
                              const updated = [...workingProfile.buyerPersonas];
                              updated[idx] = {
                                ...persona,
                                department: e.target.value.trim() || null,
                              };
                              setWorkingProfile({ ...workingProfile, buyerPersonas: updated });
                            }}
                            className="h-8 text-xs"
                          />
                        </FormField>
                        <FormField label="Seniority" htmlFor={`persona-sen-${idx}`}>
                          <Input
                            id={`persona-sen-${idx}`}
                            value={persona.seniority ?? ""}
                            placeholder="e.g. VP / Director"
                            onChange={(e) => {
                              const updated = [...workingProfile.buyerPersonas];
                              updated[idx] = {
                                ...persona,
                                seniority: e.target.value.trim() || null,
                              };
                              setWorkingProfile({ ...workingProfile, buyerPersonas: updated });
                            }}
                            className="h-8 text-xs"
                          />
                        </FormField>
                      </div>

                      <StringListEditor
                        id={`persona-titles-${idx}`}
                        label="Relevant Job Titles"
                        items={persona.jobTitles}
                        placeholder="Add job title..."
                        onChange={(next) => {
                          const updated = [...workingProfile.buyerPersonas];
                          updated[idx] = { ...persona, jobTitles: next };
                          setWorkingProfile({ ...workingProfile, buyerPersonas: updated });
                        }}
                      />

                      <FormField label="Product Relevance" htmlFor={`persona-rel-${idx}`}>
                        <Textarea
                          id={`persona-rel-${idx}`}
                          value={persona.productRelevance}
                          placeholder="Why this persona cares about the product..."
                          onChange={(e) => {
                            const updated = [...workingProfile.buyerPersonas];
                            updated[idx] = { ...persona, productRelevance: e.target.value };
                            setWorkingProfile({ ...workingProfile, buyerPersonas: updated });
                          }}
                          className="min-h-[64px] text-xs"
                        />
                      </FormField>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 7. Mandatory Criteria + 8. Preferred Criteria */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>7. Mandatory & Disqualifying Criteria</CardTitle>
                <CardDescription>
                  Hard requirements and hard disqualifiers governing fit.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <StringListEditor
                  id="prio-mandatory"
                  label="Mandatory Criteria"
                  items={workingProfile.qualificationPriorities.mandatoryCriteria}
                  placeholder="Add mandatory requirement..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      qualificationPriorities: {
                        ...workingProfile.qualificationPriorities,
                        mandatoryCriteria: next,
                      },
                    })
                  }
                />
                <StringListEditor
                  id="prio-disqualifying"
                  label="Disqualifying Criteria"
                  items={workingProfile.qualificationPriorities.disqualifyingCriteria}
                  placeholder="Add hard disqualifier..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      qualificationPriorities: {
                        ...workingProfile.qualificationPriorities,
                        disqualifyingCriteria: next,
                      },
                    })
                  }
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>8. Preferred & Optional Criteria</CardTitle>
                <CardDescription>
                  Scoring signals that elevate priority when present.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <StringListEditor
                  id="prio-strong-pref"
                  label="Strong Preference Criteria"
                  items={workingProfile.qualificationPriorities.strongPreferenceCriteria}
                  placeholder="Add strong preference..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      qualificationPriorities: {
                        ...workingProfile.qualificationPriorities,
                        strongPreferenceCriteria: next,
                      },
                    })
                  }
                />
                <StringListEditor
                  id="prio-optional"
                  label="Optional / Nice-to-Have Criteria"
                  items={workingProfile.qualificationPriorities.optionalCriteria}
                  placeholder="Add optional criterion..."
                  onChange={(next) =>
                    setWorkingProfile({
                      ...workingProfile,
                      qualificationPriorities: {
                        ...workingProfile.qualificationPriorities,
                        optionalCriteria: next,
                      },
                    })
                  }
                />
              </CardContent>
            </Card>
          </div>

          {/* 9. Missing Information + 10. Evidence & Confidence */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>9. Missing Information & Ambiguities</CardTitle>
                <CardDescription>
                  Gaps and conflicts explicitly surfaced rather than silently assumed.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Badge
                    variant={workingProfile.ambiguities.missingCompanySize ? "warning" : "success"}
                    dot
                  >
                    Company Size:{" "}
                    {workingProfile.ambiguities.missingCompanySize ? "Missing" : "Specified"}
                  </Badge>
                  <Badge
                    variant={
                      workingProfile.ambiguities.unspecifiedGeography ? "warning" : "success"
                    }
                    dot
                  >
                    Geography:{" "}
                    {workingProfile.ambiguities.unspecifiedGeography ? "Unspecified" : "Specified"}
                  </Badge>
                  <Badge
                    variant={workingProfile.ambiguities.ambiguousIndustries ? "warning" : "success"}
                    dot
                  >
                    Industries:{" "}
                    {workingProfile.ambiguities.ambiguousIndustries ? "Ambiguous" : "Clear"}
                  </Badge>
                  <Badge
                    variant={
                      workingProfile.ambiguities.missingBuyerPersonas ? "warning" : "success"
                    }
                    dot
                  >
                    Personas:{" "}
                    {workingProfile.ambiguities.missingBuyerPersonas ? "Missing" : "Specified"}
                  </Badge>
                </div>

                {workingProfile.ambiguities.conflictingInstructions.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--status-danger)]">
                      Conflicting Instructions
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--ink-secondary)]">
                      {workingProfile.ambiguities.conflictingInstructions.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {workingProfile.ambiguities.unclearRequirements.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Unclear Requirements
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--ink-muted)]">
                      {workingProfile.ambiguities.unclearRequirements.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {workingProfile.ambiguities.summaryNotes.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Analyst Notes
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--ink-muted)]">
                      {workingProfile.ambiguities.summaryNotes.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>10. Evidence & Traceability</CardTitle>
                <CardDescription>
                  Supporting excerpts, explicit vs inferred basis, confidence, and page numbers when
                  available.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {workingProfile.evidence.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)]">No evidence excerpts recorded.</p>
                ) : (
                  <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
                    {workingProfile.evidence.map((ev, idx) => (
                      <div
                        key={idx}
                        className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-[var(--ink-primary)]">
                            {ev.criterion}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Badge variant={ev.basis === "explicit" ? "clay" : "neutral"}>
                              {ev.basis}
                            </Badge>
                            <Badge
                              variant={
                                ev.confidence === "high"
                                  ? "success"
                                  : ev.confidence === "medium"
                                    ? "honey"
                                    : "warning"
                              }
                            >
                              {ev.confidence}
                            </Badge>
                            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                              {ev.sourcePage !== null ? `p.${ev.sourcePage}` : "page: —"}
                            </span>
                          </div>
                        </div>
                        {ev.supportingQuote && (
                          <blockquote className="border-l-2 border-[var(--accent-primary)]/40 pl-2.5 italic text-[var(--ink-muted)]">
                            “{ev.supportingQuote}”
                          </blockquote>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
