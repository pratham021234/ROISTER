import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { GeminiTransport } from "@/lib/ai/gemini-client";
import type { IcpProfile } from "@/lib/ai/schemas/icp-schema";

const APPROVED_ICP: IcpProfile = {
  companyProfile: {
    summary: "B2B Cloud SaaS firms with 100-500 employees.",
    targetIndustries: ["B2B SaaS"],
    preferredCompanyTypes: ["Software"],
    companySize: "100-500",
    employeeCountRange: { min: 100, max: 500, label: "100-500" },
    revenueRange: { min: null, max: null, label: null },
    geography: ["United States"],
    businessModels: ["B2B"],
    preferredMaturity: ["Series B+"],
    technologiesOrPlatforms: [],
  },
  companySignals: {
    positiveSignals: {
      strongCharacteristics: ["Cloud native"],
      businessChallenges: [],
      technologyIndicators: [],
      growthIndicators: [],
      operationalRequirements: [],
      otherExplicitCriteria: [],
    },
    negativeSignals: {
      excludedIndustries: [],
      excludedCompanyTypes: ["Agency"],
      sizeRestrictions: [],
      geographicExclusions: [],
      otherDisqualifiers: [],
    },
  },
  buyerPersonas: [
    {
      personaName: "Engineering Decision-Maker",
      jobTitles: ["CTO", "Engineering Manager", "DevOps Lead"],
      seniority: "Lead / Manager / Executive",
      department: "Engineering",
      decisionMakingAuthority: "decision_maker",
      buyingInfluence: "Economic buyer",
      responsibilities: ["Architecture"],
      productRelevance: "Core buyer",
    },
  ],
  qualificationPriorities: {
    mandatoryCriteria: ["B2B SaaS"],
    strongPreferenceCriteria: [],
    optionalCriteria: [],
    disqualifyingCriteria: ["Marketing Agency"],
  },
  ambiguities: {
    missingCompanySize: false,
    unspecifiedGeography: false,
    ambiguousIndustries: false,
    missingBuyerPersonas: false,
    conflictingInstructions: [],
    unclearRequirements: [],
    summaryNotes: [],
  },
  evidence: [],
};

interface MockTitleJob {
  id: string;
  campaignId: string;
  companyQualificationJobId: string;
  promptVersionId: string;
  icpAnalysisId: string;
  icpSnapshot: unknown;
  status:
    | "PENDING"
    | "RUNNING"
    | "PAUSED"
    | "COMPLETED"
    | "COMPLETED_WITH_ERRORS"
    | "CANCELLED"
    | "FAILED";
  totalEligibleLeads: number;
  processedLeads: number;
  fitCount: number;
  noFitCount: number;
  failedCount: number;
  batchSize: number;
  currentBatch: number;
  lastCompletedCheckpoint: number;
  activeLockId: string | null;
  lockExpiresAt: Date | null;
  pauseRequested: boolean;
  cancelRequested: boolean;
  errorSummary: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MockTitleItem {
  id: string;
  campaignId: string;
  jobId: string;
  leadId: string;
  companyIdentityId: string;
  companyQualificationId: string;
  promptVersionId: string;
  sequenceNumber: number;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  originalJobTitle: string;
  evaluatedTitle: string;
  evaluationContextKey: string;
  classification: "FIT" | "NO_FIT" | null;
  matchedDecisionMakerCategory: string | null;
  reasoningSummary: string | null;
  supportingEvidence: unknown;
  uncertaintyNotes: string | null;
  reusedFromId: string | null;
  rawOutput: unknown;
  model: string | null;
  retryCount: number;
  errorCode: string | null;
  errorMessage: string | null;
  evaluatedAt: Date | null;
}

const state = {
  callerWorkspaceId: "ws_1",
  campaigns: [
    {
      id: "cmp_1",
      workspaceId: "ws_1",
      name: "Cloud Engineering Outbound",
      description: "US SaaS",
    },
    { id: "cmp_foreign", workspaceId: "ws_2", name: "Foreign Campaign", description: null },
  ],
  icpApproved: true,
  companyQualJobStatus: "COMPLETED" as "COMPLETED" | "RUNNING" | null,
  promptVersions: [
    {
      id: "tpv_1",
      version: 1,
      name: "Title Fit v1",
      content: "Qualify CTO, Engineering Manager, DevOps Lead v1",
      status: "APPROVED" as "APPROVED" | "ARCHIVED",
    },
  ],
  companyIdentities: [
    {
      id: "cid_strong",
      campaignId: "cmp_1",
      originalName: "Strong SaaS Co",
      normalizedDomain: "strongsaas.io",
      industry: "B2B SaaS",
    },
    {
      id: "cid_potential",
      campaignId: "cmp_1",
      originalName: "Potential Cloud Co",
      normalizedDomain: "potential.io",
      industry: "B2B SaaS",
    },
    {
      id: "cid_poor",
      campaignId: "cmp_1",
      originalName: "Poor Agency Co",
      normalizedDomain: "agency.co",
      industry: "Marketing",
    },
    {
      id: "cid_insuff",
      campaignId: "cmp_1",
      originalName: "Sparse Unknown Co",
      normalizedDomain: "sparse.co",
      industry: null,
    },
    {
      id: "cid_failed",
      campaignId: "cmp_1",
      originalName: "Errored Co",
      normalizedDomain: "errored.co",
      industry: "B2B SaaS",
    },
  ],
  companyQuals: [
    {
      id: "cq_strong",
      campaignId: "cmp_1",
      jobId: "cjob_1",
      companyIdentityId: "cid_strong",
      status: "COMPLETED",
      fitStatus: "STRONG_FIT",
      score: 90,
      verdict: "Strong SaaS fit",
      reasoningSummary: "Matches ICP.",
    },
    {
      id: "cq_potential",
      campaignId: "cmp_1",
      jobId: "cjob_1",
      companyIdentityId: "cid_potential",
      status: "COMPLETED",
      fitStatus: "POTENTIAL_FIT",
      score: 65,
      verdict: "Potential fit",
      reasoningSummary: "Partial match.",
    },
    {
      id: "cq_poor",
      campaignId: "cmp_1",
      jobId: "cjob_1",
      companyIdentityId: "cid_poor",
      status: "COMPLETED",
      fitStatus: "POOR_FIT",
      score: 15,
      verdict: "Excluded",
      reasoningSummary: "Agency.",
    },
    {
      id: "cq_insuff",
      campaignId: "cmp_1",
      jobId: "cjob_1",
      companyIdentityId: "cid_insuff",
      status: "COMPLETED",
      fitStatus: "INSUFFICIENT_INFORMATION",
      score: null,
      verdict: "Insufficient",
      reasoningSummary: "Missing data.",
    },
    {
      id: "cq_failed",
      campaignId: "cmp_1",
      jobId: "cjob_1",
      companyIdentityId: "cid_failed",
      status: "FAILED",
      fitStatus: null,
      score: null,
      verdict: null,
      reasoningSummary: null,
    },
  ],
  leads: [] as Array<{
    id: string;
    campaignId: string;
    importJobId: string;
    sourceRowNumber: number;
    preprocessingStatus: string;
    fullName: string | null;
    firstName: string | null;
    lastName: string | null;
    jobTitle: string | null;
    companyIdentityId: string | null;
    originalData: Record<string, unknown>;
  }>,
  jobs: [] as MockTitleJob[],
  items: [] as MockTitleItem[],
};

vi.mock("@/lib/auth", () => ({
  getCurrentSession: async () => null,
  requireWorkspaceContext: async () => ({
    session: null,
    workspaceScope: state.callerWorkspaceId,
  }),
}));

vi.mock("@/lib/db", () => ({
  getDb: () => {
    const dbObj = {
      campaign: {
        findFirst: async ({ where }: { where: { id: string; workspaceId: string } }) =>
          state.campaigns.find((c) => c.id === where.id && c.workspaceId === where.workspaceId) ??
          null,
      },
      icpAnalysis: {
        findUnique: async () =>
          state.icpApproved
            ? { id: "icp_1", status: "APPROVED", approvedProfile: APPROVED_ICP }
            : null,
      },
      evaluationPrompt: {
        findFirst: async () => ({
          id: "ep_title_1",
          versions: state.promptVersions
            .filter((v) => v.status === "APPROVED")
            .sort((a, b) => b.version - a.version),
        }),
      },
      companyQualificationJob: {
        findFirst: async ({
          where,
        }: {
          where: { campaignId: string; status?: { in: string[] } };
        }) => {
          if (!state.companyQualJobStatus || where.campaignId !== "cmp_1") return null;
          if (where.status?.in && !where.status.in.includes(state.companyQualJobStatus)) {
            return null;
          }
          return { id: "cjob_1", importJobId: "imp_1", status: state.companyQualJobStatus };
        },
      },
      companyQualification: {
        findMany: async ({
          where,
        }: {
          where: { jobId: string; status: string; fitStatus: { in: string[] } };
        }) =>
          state.companyQuals
            .filter(
              (cq) =>
                cq.jobId === where.jobId &&
                cq.status === where.status &&
                cq.fitStatus !== null &&
                where.fitStatus.in.includes(cq.fitStatus)
            )
            .map((cq) => ({
              ...cq,
              companyIdentity: state.companyIdentities.find((c) => c.id === cq.companyIdentityId)!,
            })),
      },
      lead: {
        findMany: async ({
          where,
        }: {
          where: { campaignId: string; importJobId: string; preprocessingStatus: string };
        }) =>
          state.leads.filter(
            (l) =>
              l.campaignId === where.campaignId &&
              l.importJobId === where.importJobId &&
              l.preprocessingStatus === where.preprocessingStatus
          ),
      },
      titleQualificationJob: {
        findFirst: async ({
          where,
        }: {
          where: { campaignId: string; id?: string; status?: { in: string[] } };
        }) => {
          const filtered = state.jobs
            .filter(
              (j) =>
                j.campaignId === where.campaignId &&
                (!where.id || j.id === where.id) &&
                (!where.status?.in || where.status.in.includes(j.status))
            )
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
          const job = filtered[0];
          if (!job) return null;
          const pv = state.promptVersions.find((v) => v.id === job.promptVersionId)!;
          return { ...job, promptVersion: pv };
        },
        findUnique: async ({ where }: { where: { id: string } }) =>
          state.jobs.find((j) => j.id === where.id) ?? null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const now = new Date();
          const created: MockTitleJob = {
            id: `tjob_${state.jobs.length + 1}`,
            campaignId: String(data.campaignId),
            companyQualificationJobId: String(data.companyQualificationJobId),
            promptVersionId: String(data.promptVersionId),
            icpAnalysisId: String(data.icpAnalysisId),
            icpSnapshot: data.icpSnapshot,
            status: "PENDING",
            totalEligibleLeads: Number(data.totalEligibleLeads ?? 0),
            processedLeads: 0,
            fitCount: 0,
            noFitCount: 0,
            failedCount: 0,
            batchSize: Number(data.batchSize ?? 25),
            currentBatch: 0,
            lastCompletedCheckpoint: 0,
            activeLockId: null,
            lockExpiresAt: null,
            pauseRequested: Boolean(data.pauseRequested ?? false),
            cancelRequested: Boolean(data.cancelRequested ?? false),
            errorSummary: null,
            startedAt: null,
            completedAt: null,
            createdAt: new Date(now.getTime() + state.jobs.length),
            updatedAt: now,
          };
          state.jobs.push(created);
          return created;
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<MockTitleJob> }) => {
          const job = state.jobs.find((j) => j.id === where.id)!;
          Object.assign(job, data, { updatedAt: new Date() });
          return job;
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: {
            id: string;
            activeLockId?: string;
            pauseRequested?: boolean;
            cancelRequested?: boolean;
            status?: string | { in: string[] };
            OR?: Array<{ activeLockId: null } | { lockExpiresAt: { lt: Date } }>;
          };
          data: Partial<MockTitleJob>;
        }) => {
          const job = state.jobs.find((j) => j.id === where.id);
          if (!job) return { count: 0 };
          if (where.activeLockId !== undefined && job.activeLockId !== where.activeLockId) {
            return { count: 0 };
          }
          if (where.pauseRequested !== undefined && job.pauseRequested !== where.pauseRequested) {
            return { count: 0 };
          }
          if (
            where.cancelRequested !== undefined &&
            job.cancelRequested !== where.cancelRequested
          ) {
            return { count: 0 };
          }
          if (where.status !== undefined) {
            const allowed = typeof where.status === "string" ? [where.status] : where.status.in;
            if (!allowed.includes(job.status)) return { count: 0 };
          }
          if (where.OR) {
            const now = Date.now();
            const canLock =
              job.activeLockId === null ||
              (job.lockExpiresAt !== null && job.lockExpiresAt.getTime() < now);
            if (!canLock) return { count: 0 };
          }
          Object.assign(job, data, { updatedAt: new Date() });
          return { count: 1 };
        },
      },
      titleQualification: {
        createMany: async ({
          data,
        }: {
          data: Array<{
            campaignId: string;
            jobId: string;
            leadId: string;
            companyIdentityId: string;
            companyQualificationId: string;
            promptVersionId: string;
            sequenceNumber: number;
            status: "PENDING";
            originalJobTitle: string;
            evaluatedTitle: string;
            evaluationContextKey: string;
          }>;
        }) => {
          for (const row of data) {
            state.items.push({
              id: `tq_${state.items.length + 1}`,
              campaignId: row.campaignId,
              jobId: row.jobId,
              leadId: row.leadId,
              companyIdentityId: row.companyIdentityId,
              companyQualificationId: row.companyQualificationId,
              promptVersionId: row.promptVersionId,
              sequenceNumber: row.sequenceNumber,
              status: "PENDING",
              originalJobTitle: row.originalJobTitle,
              evaluatedTitle: row.evaluatedTitle,
              evaluationContextKey: row.evaluationContextKey,
              classification: null,
              matchedDecisionMakerCategory: null,
              reasoningSummary: null,
              supportingEvidence: null,
              uncertaintyNotes: null,
              reusedFromId: null,
              rawOutput: null,
              model: null,
              retryCount: 0,
              errorCode: null,
              errorMessage: null,
              evaluatedAt: null,
            });
          }
          return { count: data.length };
        },
        findFirst: async ({
          where,
        }: {
          where: {
            id?: string;
            campaignId?: string;
            jobId?: string;
            evaluationContextKey?: string;
            status?: string;
          };
        }) => {
          const item = state.items
            .filter(
              (i) =>
                (!where.id || i.id === where.id) &&
                (!where.campaignId || i.campaignId === where.campaignId) &&
                (!where.jobId || i.jobId === where.jobId) &&
                (!where.evaluationContextKey ||
                  i.evaluationContextKey === where.evaluationContextKey) &&
                (!where.status || i.status === where.status)
            )
            .sort((a, b) => a.sequenceNumber - b.sequenceNumber)[0];

          if (!item) return null;
          return {
            ...item,
            lead: state.leads.find((l) => l.id === item.leadId)!,
            companyIdentity: state.companyIdentities.find((c) => c.id === item.companyIdentityId)!,
            companyQualification: state.companyQuals.find(
              (cq) => cq.id === item.companyQualificationId
            )!,
            promptVersion: state.promptVersions.find((v) => v.id === item.promptVersionId)!,
          };
        },
        findMany: async ({
          where,
          skip,
          take,
        }: {
          where: {
            jobId: string;
            campaignId?: string;
            status?: string;
            classification?: string;
            OR?: Array<Record<string, unknown>>;
          };
          skip?: number;
          take?: number;
        }) => {
          let searchTerm: string | null = null;
          if (where.OR && where.OR.length > 0) {
            const first = where.OR[0] as { originalJobTitle?: { contains: string } };
            searchTerm = first.originalJobTitle?.contains?.toLowerCase() ?? null;
          }

          const filtered = state.items
            .filter((item) => {
              if (item.jobId !== where.jobId) return false;
              if (where.campaignId && item.campaignId !== where.campaignId) return false;
              if (where.status && item.status !== where.status) return false;
              if (where.classification && item.classification !== where.classification)
                return false;
              if (searchTerm) {
                const lead = state.leads.find((l) => l.id === item.leadId);
                const comp = state.companyIdentities.find((c) => c.id === item.companyIdentityId);
                const hay = [
                  item.originalJobTitle,
                  item.evaluatedTitle,
                  item.matchedDecisionMakerCategory,
                  lead?.fullName,
                  comp?.originalName,
                ]
                  .filter(Boolean)
                  .join(" ")
                  .toLowerCase();
                if (!hay.includes(searchTerm)) return false;
              }
              return true;
            })
            .sort((a, b) => a.sequenceNumber - b.sequenceNumber);

          const start = skip ?? 0;
          const end = take !== undefined ? start + take : filtered.length;
          return filtered.slice(start, end).map((item) => ({
            ...item,
            lead: state.leads.find((l) => l.id === item.leadId)!,
            companyIdentity: state.companyIdentities.find((c) => c.id === item.companyIdentityId)!,
            companyQualification: state.companyQuals.find(
              (cq) => cq.id === item.companyQualificationId
            )!,
            promptVersion: state.promptVersions.find((v) => v.id === item.promptVersionId)!,
          }));
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: { id?: { in: string[] }; jobId?: string; status?: string };
          data: Partial<MockTitleItem>;
        }) => {
          let count = 0;
          for (const item of state.items) {
            const matchIds = !where.id?.in || where.id.in.includes(item.id);
            const matchJob = !where.jobId || item.jobId === where.jobId;
            const matchStatus = !where.status || item.status === where.status;
            if (matchIds && matchJob && matchStatus) {
              Object.assign(item, data);
              count += 1;
            }
          }
          return { count };
        },
        count: async ({
          where,
        }: {
          where: { jobId: string; campaignId?: string; status?: string; classification?: string };
        }) =>
          state.items.filter(
            (i) =>
              i.jobId === where.jobId &&
              (!where.campaignId || i.campaignId === where.campaignId) &&
              (!where.status || i.status === where.status) &&
              (!where.classification || i.classification === where.classification)
          ).length,
        groupBy: async ({ where }: { by: string[]; where: { jobId: string } }) => {
          const buckets = new Map<
            string,
            { status: string; classification: string | null; count: number }
          >();
          for (const item of state.items.filter((i) => i.jobId === where.jobId)) {
            const key = `${item.status}:${item.classification}`;
            const b = buckets.get(key) ?? {
              status: item.status,
              classification: item.classification,
              count: 0,
            };
            b.count += 1;
            buckets.set(key, b);
          }
          return Array.from(buckets.values()).map((b) => ({
            status: b.status,
            classification: b.classification,
            _count: { _all: b.count },
          }));
        },
      },
    };

    return {
      ...dbObj,
      $transaction: async <T>(fn: (tx: typeof dbObj) => Promise<T>) => fn(dbObj),
    };
  },
}));

import {
  QualificationJobConflictError,
  QualificationPrerequisiteError,
} from "@/features/qualification/server/company-qualification-service";
import {
  cancelTitleQualificationJob,
  getTitleQualificationStatus,
  pauseTitleQualificationJob,
  processTitleQualificationChunk,
  resumeTitleQualificationJob,
  retryFailedTitleQualifications,
  startTitleQualificationJob,
} from "@/features/qualification/server/title-qualification-service";
import { GET as statusRoute } from "@/app/api/campaigns/[campaignId]/qualification/title/status/route";
import { POST as startRoute } from "@/app/api/campaigns/[campaignId]/qualification/title/start/route";
import { POST as pauseRoute } from "@/app/api/campaigns/[campaignId]/qualification/title/pause/route";
import { POST as resumeRoute } from "@/app/api/campaigns/[campaignId]/qualification/title/resume/route";
import { POST as cancelRoute } from "@/app/api/campaigns/[campaignId]/qualification/title/cancel/route";
import { POST as retryRoute } from "@/app/api/campaigns/[campaignId]/qualification/title/retry/route";
import { GET as resultsRoute } from "@/app/api/campaigns/[campaignId]/qualification/title/results/route";
import { GET as resultDetailRoute } from "@/app/api/campaigns/[campaignId]/qualification/title/results/[resultId]/route";

function titleDecisionJson(titleText: string) {
  const isFit =
    titleText.toLowerCase().includes("cto") ||
    titleText.toLowerCase().includes("engineering manager") ||
    titleText.toLowerCase().includes("devops lead");

  return JSON.stringify({
    classification: isFit ? "FIT" : "NO_FIT",
    matchedDecisionMakerCategory: isFit ? "Engineering Decision-Maker" : null,
    reasoningSummary: isFit
      ? `${titleText} directly maps to target Engineering Decision-Maker persona.`
      : `${titleText} does not belong to target Engineering buyer personas.`,
    supportingEvidence: [
      {
        claim: `Observed job title: ${titleText}`,
        sourceField: "jobTitle",
        observedValue: titleText,
        basis: "observed",
      },
    ],
    uncertaintyNotes: "Standard title evaluation completed from CSV attributes.",
  });
}

describe("Title Fit qualification engine, eligibility filtering, safe reuse, reliability, and API routes", () => {
  beforeEach(() => {
    state.callerWorkspaceId = "ws_1";
    state.icpApproved = true;
    state.companyQualJobStatus = "COMPLETED";
    state.promptVersions = [
      {
        id: "tpv_1",
        version: 1,
        name: "Title Fit v1",
        content: "Qualify CTO, Engineering Manager, DevOps Lead v1",
        status: "APPROVED",
      },
    ];
    state.jobs = [];
    state.items = [];
    state.leads = [
      // Eligible: STRONG_FIT company, usable title
      {
        id: "lead_1",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 1,
        preprocessingStatus: "VALID",
        fullName: "Alice Chen",
        firstName: "Alice",
        lastName: "Chen",
        jobTitle: "Chief Technology Officer (CTO)",
        companyIdentityId: "cid_strong",
        originalData: {},
      },
      // Eligible: POTENTIAL_FIT company, identical title & industry context -> safe reuse candidate!
      {
        id: "lead_2",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 2,
        preprocessingStatus: "VALID",
        fullName: "Bob Smith",
        firstName: "Bob",
        lastName: "Smith",
        jobTitle: "Chief Technology Officer (CTO)",
        companyIdentityId: "cid_potential",
        originalData: {},
      },
      // Eligible: STRONG_FIT company, NO_FIT title
      {
        id: "lead_3",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 3,
        preprocessingStatus: "VALID",
        fullName: "Carol Diaz",
        firstName: "Carol",
        lastName: "Diaz",
        jobTitle: "Marketing Manager",
        companyIdentityId: "cid_strong",
        originalData: {},
      },
      // Excluded: missing / unusable title
      {
        id: "lead_missing_title",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 4,
        preprocessingStatus: "VALID",
        fullName: "No Title Lead",
        firstName: "No",
        lastName: "Title",
        jobTitle: "N/A",
        companyIdentityId: "cid_strong",
        originalData: {},
      },
      // Excluded: POOR_FIT company
      {
        id: "lead_poor_comp",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 5,
        preprocessingStatus: "VALID",
        fullName: "Poor Comp Lead",
        firstName: "Poor",
        lastName: "Lead",
        jobTitle: "CTO",
        companyIdentityId: "cid_poor",
        originalData: {},
      },
      // Excluded: INSUFFICIENT_INFORMATION company
      {
        id: "lead_insuff_comp",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 6,
        preprocessingStatus: "VALID",
        fullName: "Sparse Comp Lead",
        firstName: "Sparse",
        lastName: "Lead",
        jobTitle: "Engineering Manager",
        companyIdentityId: "cid_insuff",
        originalData: {},
      },
      // Excluded: FAILED / un-evaluated company
      {
        id: "lead_failed_comp",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 7,
        preprocessingStatus: "VALID",
        fullName: "Errored Comp Lead",
        firstName: "Errored",
        lastName: "Lead",
        jobTitle: "DevOps Lead",
        companyIdentityId: "cid_failed",
        originalData: {},
      },
    ];
  });

  it("enforces strict eligibility restrictions and prerequisites cleanly", async () => {
    const status = await getTitleQualificationStatus("cmp_1", "ws_1");
    expect(status.prerequisites.eligibleLeadsCount).toBe(3); // ONLY lead_1, lead_2, lead_3
    expect(status.prerequisites.excludedByCompanyFitCount).toBe(3); // poor, insuff, failed companies
    expect(status.prerequisites.excludedMissingTitleCount).toBe(1); // "N/A" title excluded!

    // Missing ICP blocks job creation
    state.icpApproved = false;
    await expect(startTitleQualificationJob("cmp_1", "ws_1")).rejects.toThrowError(
      QualificationPrerequisiteError
    );
    state.icpApproved = true;

    // Incomplete Company Fit blocks job creation
    state.companyQualJobStatus = "RUNNING";
    await expect(startTitleQualificationJob("cmp_1", "ws_1")).rejects.toThrowError(
      QualificationPrerequisiteError
    );
    state.companyQualJobStatus = "COMPLETED";

    // Missing approved Title Fit prompt blocks job creation
    state.promptVersions = [];
    await expect(startTitleQualificationJob("cmp_1", "ws_1")).rejects.toThrowError(
      QualificationPrerequisiteError
    );
  });

  it("safely reuses identical title+context results across batches, locks prompt version, and handles pause/resume/crash recovery", async () => {
    const started = await startTitleQualificationJob("cmp_1", "ws_1", { batchSize: 1 });
    const jobId = started.job!.id;
    expect(started.job?.totalEligibleLeads).toBe(3);

    // Upgrade Title Fit prompt to v2 mid-job -> running job keeps using locked v1!
    state.promptVersions[0]!.status = "ARCHIVED";
    state.promptVersions.push({
      id: "tpv_2",
      version: 2,
      name: "Title Fit v2",
      content: "Updated v2 prompt",
      status: "APPROVED",
    });

    const aiPromptsSeen: string[] = [];
    const transport: GeminiTransport = {
      async generateJsonText(req) {
        aiPromptsSeen.push(req.contents);
        const parsedTitleMatch = req.contents.match(/"jobTitle":\s*"([^"]+)"/);
        return { text: titleDecisionJson(parsedTitleMatch?.[1] ?? "Unknown") };
      },
    };

    // Batch 1: lead_1 ("Chief Technology Officer (CTO)") -> 1 AI call
    const afterBatch1 = await processTitleQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      transport,
    });
    expect(aiPromptsSeen).toHaveLength(1);
    expect(aiPromptsSeen[0]).toContain("v1");
    expect(afterBatch1.job?.fitCount).toBe(1);
    expect(afterBatch1.job?.lastCompletedCheckpoint).toBe(1);

    // Manual pause between batches
    await pauseTitleQualificationJob("cmp_1", "ws_1", jobId);
    // Unresumed process call does NOT execute Gemini
    const blockedBypass = await processTitleQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      transport,
    });
    expect(blockedBypass.job?.status).toBe("PAUSED");
    expect(aiPromptsSeen).toHaveLength(1);

    // Duplicate start rejected while PAUSED
    await expect(startTitleQualificationJob("cmp_1", "ws_1")).rejects.toThrowError(
      QualificationJobConflictError
    );

    // Resume from checkpoint -> simulates an orphaned PROCESSING item left by crash on lead_2 too!
    state.items[1]!.status = "PROCESSING";
    await resumeTitleQualificationJob("cmp_1", "ws_1", jobId);
    expect(state.items[1]!.status).toBe("PENDING");

    // Batch 2: lead_2 has identical title + B2B SaaS context -> SAFELY REUSED from lead_1 with ZERO AI call!
    const afterBatch2 = await processTitleQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      transport,
    });
    expect(aiPromptsSeen).toHaveLength(1); // Still only 1 AI call total!
    expect(afterBatch2.job?.fitCount).toBe(2);
    expect(state.items[1]!.reusedFromId).toBe(state.items[0]!.id);

    // Batch 3: lead_3 ("Marketing Manager") -> distinct title -> triggers 2nd AI call -> NO_FIT
    const finalStatus = await processTitleQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      transport,
    });
    expect(aiPromptsSeen).toHaveLength(2);
    expect(finalStatus.job?.status).toBe("COMPLETED");
    expect(finalStatus.job?.fitCount).toBe(2);
    expect(finalStatus.job?.noFitCount).toBe(1);
    expect(finalStatus.job?.lastCompletedCheckpoint).toBe(3);
  });

  it("handles quota exhaustion, selective retries, stale worker lease fencing, and all API auth/validation routes", async () => {
    // Unauthorized foreign campaign & invalid workspace scope -> 404
    const resForeign = await statusRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_foreign/qualification/title/status"),
      { params: Promise.resolve({ campaignId: "cmp_foreign" }) }
    );
    expect(resForeign.status).toBe(404);

    // Start via route handler -> 201
    const resStart = await startRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/title/start", {
        method: "POST",
        body: JSON.stringify({ batchSize: 2 }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resStart.status).toBe(201);
    const jobId = ((await resStart.json()) as { data: { job: { id: string } } }).data.job.id;

    // Duplicate start -> 409
    const resDup = await startRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/title/start", {
        method: "POST",
        body: "{}",
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resDup.status).toBe(409);

    // Quota exhaustion mid-job on lead 2 -> leads 1 succeeds, lead 2 FAILED, lead 3 remains PENDING -> PAUSED
    let callCount = 0;
    const quotaTransport: GeminiTransport = {
      async generateJsonText() {
        callCount += 1;
        if (callCount === 2) {
          throw Object.assign(new Error("Exceeded your current quota"), { status: 429 });
        }
        // Make lead 3 ("Marketing Manager") hit first? No, lead 1 & 2 share context so reuse could skip 2!
        // Wait: batchSize is 2, lead 1 & lead 2 share context; force quota on first call to test failure + recovery cleanly, OR test distinct titles below.
        return { text: titleDecisionJson("Chief Technology Officer (CTO)") };
      },
    };

    // Change lead_2 title slightly for this test so callCount === 2 triggers quota on lead_2 specifically
    state.items[1]!.evaluatedTitle = "VP Engineering";
    state.items[1]!.evaluationContextKey = "distinct_vp_eng";

    const quotaPaused = await processTitleQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      batchSize: 2,
      transport: quotaTransport,
    });
    expect(quotaPaused.job?.status).toBe("PAUSED");
    expect(quotaPaused.job?.fitCount).toBe(1);
    expect(quotaPaused.job?.failedCount).toBe(1);

    // Concurrent lock prevents retry -> 409
    state.jobs[0]!.activeLockId = "worker-lock";
    state.jobs[0]!.lockExpiresAt = new Date(Date.now() + 60_000);
    const resRetryLocked = await retryRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/title/retry", {
        method: "POST",
        body: JSON.stringify({ jobId }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resRetryLocked.status).toBe(409);

    // Release lock, retry failed -> preserves lead 1, processes lead 2 + lead 3 cleanly
    state.jobs[0]!.activeLockId = null;
    state.jobs[0]!.lockExpiresAt = null;
    const resRetry = await retryRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/title/retry", {
        method: "POST",
        body: JSON.stringify({ jobId }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resRetry.status).toBe(200);

    // Stale worker check on remaining items
    const staleTransport: GeminiTransport = {
      async generateJsonText() {
        // Simulate newer worker stealing lease and committing item 2 as NO_FIT
        state.jobs[0]!.activeLockId = "newer-worker";
        state.jobs[0]!.lockExpiresAt = new Date(Date.now() + 60_000);
        state.items[1]!.status = "COMPLETED";
        state.items[1]!.classification = "NO_FIT";
        return { text: titleDecisionJson("Chief Technology Officer (CTO)") };
      },
    };
    await expect(
      processTitleQualificationChunk({
        campaignId: "cmp_1",
        workspaceId: "ws_1",
        jobId,
        batchSize: 1,
        transport: staleTransport,
      })
    ).rejects.toThrowError(QualificationJobConflictError);
    // Stale worker did NOT overwrite newer-worker classification!
    expect(state.items[1]!.classification).toBe("NO_FIT");

    // Pause, Resume, Cancel endpoints & distinct terminal cancellation
    state.jobs[0]!.activeLockId = null;
    state.jobs[0]!.lockExpiresAt = null;
    const resPause = await pauseRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/title/pause", {
        method: "POST",
        body: JSON.stringify({ jobId }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resPause.status).toBe(200);

    const resResume = await resumeRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/title/resume", {
        method: "POST",
        body: JSON.stringify({ jobId }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resResume.status).toBe(200);

    const resCancel = await cancelRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/title/cancel", {
        method: "POST",
        body: JSON.stringify({ jobId }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resCancel.status).toBe(200);
    await expect(resumeTitleQualificationJob("cmp_1", "ws_1", jobId)).rejects.toThrowError(
      QualificationJobConflictError
    );
    await expect(cancelTitleQualificationJob("cmp_1", "ws_1", jobId)).rejects.toThrowError(
      QualificationJobConflictError
    );
    await expect(retryFailedTitleQualifications("cmp_1", "ws_1", jobId)).rejects.toThrowError(
      QualificationJobConflictError
    );

    // Filtered results + invalid pagination (400) + cross-tenant detail check (404)
    const resFiltered = await resultsRoute(
      new NextRequest(
        "http://localhost:3000/api/campaigns/cmp_1/qualification/title/results?filter=FIT&search=Alice&page=1&pageSize=10"
      ),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resFiltered.status).toBe(200);
    const filteredData = (await resFiltered.json()) as {
      data: { items: Array<{ id: string }> };
    };
    expect(filteredData.data.items).toHaveLength(1);

    const resBadPage = await resultsRoute(
      new NextRequest(
        "http://localhost:3000/api/campaigns/cmp_1/qualification/title/results?page=0"
      ),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resBadPage.status).toBe(400);

    const targetItemId = filteredData.data.items[0]!.id;
    state.callerWorkspaceId = "ws_2";
    const resUnauthorizedDetail = await resultDetailRoute(
      new NextRequest(
        `http://localhost:3000/api/campaigns/cmp_1/qualification/title/results/${targetItemId}`
      ),
      { params: Promise.resolve({ campaignId: "cmp_1", resultId: targetItemId }) }
    );
    expect(resUnauthorizedDetail.status).toBe(404);
  });
});
