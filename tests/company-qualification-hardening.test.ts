import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { GeminiTransport } from "@/lib/ai/gemini-client";
import type { IcpProfile } from "@/lib/ai/schemas/icp-schema";

const APPROVED_ICP: IcpProfile = {
  companyProfile: {
    summary: "US B2B SaaS firms with 100-500 employees.",
    targetIndustries: ["B2B SaaS", "FinTech"],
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
      strongCharacteristics: ["Recurring revenue"],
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
      personaName: "VP Sales",
      jobTitles: ["VP Sales"],
      seniority: "VP",
      department: "Sales",
      decisionMakingAuthority: "decision_maker",
      buyingInfluence: null,
      responsibilities: [],
      productRelevance: "Core buyer",
    },
  ],
  qualificationPriorities: {
    mandatoryCriteria: ["B2B SaaS"],
    strongPreferenceCriteria: [],
    optionalCriteria: [],
    disqualifyingCriteria: ["Agency"],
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

interface MockCampaign {
  id: string;
  workspaceId: string;
  name: string;
}

interface MockIdentity {
  id: string;
  campaignId: string;
  importJobId: string;
  identityKey: string;
  normalizedName: string | null;
  normalizedDomain: string | null;
  originalName: string | null;
  originalDomain: string | null;
  industry: string | null;
  employeeCount: string | null;
  revenue: string | null;
  location: string | null;
  companyDescription: string | null;
  sourceData: unknown;
  contactCount: number;
}

interface MockJob {
  id: string;
  campaignId: string;
  importJobId: string;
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
  totalCompanies: number;
  processedCompanies: number;
  successfulCompanies: number;
  failedCompanies: number;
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

interface MockItem {
  id: string;
  campaignId: string;
  companyIdentityId: string;
  jobId: string;
  promptVersionId: string;
  sequenceNumber: number;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  fitStatus: "STRONG_FIT" | "POTENTIAL_FIT" | "POOR_FIT" | "INSUFFICIENT_INFORMATION" | null;
  score: number | null;
  confidence: "HIGH" | "MEDIUM" | "LOW" | null;
  verdict: string | null;
  reasoningSummary: string | null;
  keySignal: string | null;
  criterionEvaluations: unknown;
  positiveSignals: unknown;
  negativeSignals: unknown;
  missingInformation: unknown;
  supportingEvidence: unknown;
  disqualificationReasons: unknown;
  uncertaintyNotes: string | null;
  rawOutput: unknown;
  model: string | null;
  retryCount: number;
  errorCode: string | null;
  errorMessage: string | null;
  evaluatedAt: Date | null;
}

const mockState = {
  callerWorkspaceId: "ws_1",
  campaigns: [] as MockCampaign[],
  approvedIcpCampaigns: new Set<string>(),
  approvedPromptCampaigns: new Set<string>(),
  leads: [] as Array<{
    id: string;
    campaignId: string;
    importJobId: string;
    sourceRowNumber: number;
    preprocessingStatus: string;
    companyName: string | null;
    companyDomain: string | null;
    companyDescription: string | null;
    industry: string | null;
    employeeCount: string | null;
    location: string | null;
    originalData: Record<string, unknown>;
    companyIdentityId: string | null;
  }>,
  identities: [] as MockIdentity[],
  jobs: [] as MockJob[],
  items: [] as MockItem[],
};

vi.mock("@/lib/auth", () => ({
  getCurrentSession: async () => null,
  requireWorkspaceContext: async () => ({
    session: null,
    workspaceScope: mockState.callerWorkspaceId,
  }),
}));

vi.mock("@/lib/db", () => ({
  getDb: () => {
    const dbObj = {
      campaign: {
        findFirst: async ({ where }: { where: { id: string; workspaceId: string } }) =>
          mockState.campaigns.find(
            (c) => c.id === where.id && c.workspaceId === where.workspaceId
          ) ?? null,
      },
      icpAnalysis: {
        findUnique: async ({ where }: { where: { campaignId: string } }) =>
          mockState.approvedIcpCampaigns.has(where.campaignId)
            ? { id: `icp_${where.campaignId}`, status: "APPROVED", approvedProfile: APPROVED_ICP }
            : null,
      },
      evaluationPrompt: {
        findFirst: async ({ where }: { where: { campaignId: string } }) =>
          mockState.approvedPromptCampaigns.has(where.campaignId)
            ? {
                id: `ep_${where.campaignId}`,
                versions: [
                  {
                    id: `pv_${where.campaignId}`,
                    version: 1,
                    name: "Company Fit v1",
                    content: "Evaluate US B2B SaaS firms",
                    status: "APPROVED",
                  },
                ],
              }
            : { id: `ep_${where.campaignId}`, versions: [] },
      },
      importJob: {
        findFirst: async ({ where }: { where: { campaignId: string } }) => {
          const leads = mockState.leads.filter((l) => l.campaignId === where.campaignId);
          return leads.length > 0
            ? { id: `imp_${where.campaignId}`, remainingRows: leads.length, status: "COMPLETED" }
            : null;
        },
      },
      lead: {
        findMany: async ({ where }: { where: { campaignId: string } }) =>
          mockState.leads.filter((l) => l.campaignId === where.campaignId),
        updateMany: async ({
          where,
          data,
        }: {
          where: { id: { in: string[] } };
          data: { companyIdentityId: string };
        }) => {
          for (const l of mockState.leads) {
            if (where.id.in.includes(l.id)) l.companyIdentityId = data.companyIdentityId;
          }
          return { count: where.id.in.length };
        },
      },
      companyIdentity: {
        upsert: async ({
          where,
          create,
          update,
        }: {
          where: {
            campaignId_importJobId_identityKey: {
              campaignId: string;
              importJobId: string;
              identityKey: string;
            };
          };
          create: Omit<MockIdentity, "id">;
          update: Partial<MockIdentity>;
        }) => {
          const key = where.campaignId_importJobId_identityKey;
          const existing = mockState.identities.find(
            (i) =>
              i.campaignId === key.campaignId &&
              i.importJobId === key.importJobId &&
              i.identityKey === key.identityKey
          );
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          const created: MockIdentity = {
            id: `cid_${mockState.identities.length + 1}`,
            ...create,
          };
          mockState.identities.push(created);
          return created;
        },
      },
      companyQualificationJob: {
        findFirst: async ({
          where,
        }: {
          where: { campaignId: string; id?: string; status?: { in: string[] } };
        }) => {
          const filtered = mockState.jobs
            .filter(
              (j) =>
                j.campaignId === where.campaignId &&
                (!where.id || j.id === where.id) &&
                (!where.status?.in || where.status.in.includes(j.status))
            )
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
          const job = filtered[0];
          if (!job) return null;
          return {
            ...job,
            promptVersion: {
              id: job.promptVersionId,
              version: 1,
              name: "Company Fit v1",
              content: "Evaluate US B2B SaaS firms",
            },
          };
        },
        findUnique: async ({ where }: { where: { id: string } }) =>
          mockState.jobs.find((j) => j.id === where.id) ?? null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const now = new Date();
          const created: MockJob = {
            id: `qjob_${mockState.jobs.length + 1}`,
            campaignId: String(data.campaignId),
            importJobId: String(data.importJobId),
            promptVersionId: String(data.promptVersionId),
            icpAnalysisId: String(data.icpAnalysisId),
            icpSnapshot: data.icpSnapshot,
            status: "PENDING",
            totalCompanies: Number(data.totalCompanies ?? 0),
            processedCompanies: 0,
            successfulCompanies: 0,
            failedCompanies: 0,
            batchSize: Number(data.batchSize ?? 10),
            currentBatch: 0,
            lastCompletedCheckpoint: 0,
            activeLockId: null,
            lockExpiresAt: null,
            pauseRequested: Boolean(data.pauseRequested ?? false),
            cancelRequested: Boolean(data.cancelRequested ?? false),
            errorSummary: null,
            startedAt: null,
            completedAt: null,
            createdAt: new Date(now.getTime() + mockState.jobs.length),
            updatedAt: now,
          };
          mockState.jobs.push(created);
          return created;
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<MockJob> }) => {
          const job = mockState.jobs.find((j) => j.id === where.id)!;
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
          data: Partial<MockJob>;
        }) => {
          const job = mockState.jobs.find((j) => j.id === where.id);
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
      companyQualification: {
        createMany: async ({
          data,
        }: {
          data: Array<{
            campaignId: string;
            companyIdentityId: string;
            jobId: string;
            promptVersionId: string;
            sequenceNumber: number;
            status: "PENDING";
          }>;
        }) => {
          for (const row of data) {
            mockState.items.push({
              id: `cq_${mockState.items.length + 1}`,
              campaignId: row.campaignId,
              companyIdentityId: row.companyIdentityId,
              jobId: row.jobId,
              promptVersionId: row.promptVersionId,
              sequenceNumber: row.sequenceNumber,
              status: "PENDING",
              fitStatus: null,
              score: null,
              confidence: null,
              verdict: null,
              reasoningSummary: null,
              keySignal: null,
              criterionEvaluations: null,
              positiveSignals: null,
              negativeSignals: null,
              missingInformation: null,
              supportingEvidence: null,
              disqualificationReasons: null,
              uncertaintyNotes: null,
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
        findFirst: async ({ where }: { where: { id: string; campaignId: string } }) => {
          const item = mockState.items.find(
            (i) => i.id === where.id && i.campaignId === where.campaignId
          );
          if (!item) return null;
          return {
            ...item,
            companyIdentity: mockState.identities.find((c) => c.id === item.companyIdentityId)!,
            promptVersion: { id: item.promptVersionId, version: 1, name: "Company Fit v1" },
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
            fitStatus?: string;
            companyIdentity?: { OR: Array<Record<string, { contains: string }>> };
          };
          skip?: number;
          take?: number;
        }) => {
          const searchTerm = where.companyIdentity?.OR[0]?.originalName?.contains?.toLowerCase();
          const filtered = mockState.items
            .filter((item) => {
              if (item.jobId !== where.jobId) return false;
              if (where.campaignId && item.campaignId !== where.campaignId) return false;
              if (where.status && item.status !== where.status) return false;
              if (where.fitStatus && item.fitStatus !== where.fitStatus) return false;
              if (searchTerm) {
                const identity = mockState.identities.find((c) => c.id === item.companyIdentityId);
                const hay = [
                  identity?.originalName,
                  identity?.normalizedName,
                  identity?.normalizedDomain,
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
            companyIdentity: mockState.identities.find((c) => c.id === item.companyIdentityId)!,
            promptVersion: { id: item.promptVersionId, version: 1, name: "Company Fit v1" },
          }));
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: { id?: { in: string[] }; jobId?: string; status?: string };
          data: Partial<MockItem>;
        }) => {
          let count = 0;
          for (const item of mockState.items) {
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
          where: { jobId: string; campaignId?: string; status?: string; fitStatus?: string };
        }) =>
          mockState.items.filter(
            (i) =>
              i.jobId === where.jobId &&
              (!where.campaignId || i.campaignId === where.campaignId) &&
              (!where.status || i.status === where.status) &&
              (!where.fitStatus || i.fitStatus === where.fitStatus)
          ).length,
        groupBy: async ({ where }: { by: string[]; where: { jobId: string } }) => {
          const buckets = new Map<
            string,
            { status: string; fitStatus: string | null; count: number }
          >();
          for (const item of mockState.items.filter((i) => i.jobId === where.jobId)) {
            const key = `${item.status}:${item.fitStatus}`;
            const b = buckets.get(key) ?? {
              status: item.status,
              fitStatus: item.fitStatus,
              count: 0,
            };
            b.count += 1;
            buckets.set(key, b);
          }
          return Array.from(buckets.values()).map((b) => ({
            status: b.status,
            fitStatus: b.fitStatus,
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
  cancelCompanyQualificationJob,
  pauseCompanyQualificationJob,
  processCompanyQualificationChunk,
  resumeCompanyQualificationJob,
  retryFailedCompanyQualifications,
  startCompanyQualificationJob,
} from "@/features/qualification/server/company-qualification-service";
import { GET as statusRoute } from "@/app/api/campaigns/[campaignId]/qualification/company/status/route";
import { POST as startRoute } from "@/app/api/campaigns/[campaignId]/qualification/company/start/route";
import { POST as pauseRoute } from "@/app/api/campaigns/[campaignId]/qualification/company/pause/route";
import { POST as resumeRoute } from "@/app/api/campaigns/[campaignId]/qualification/company/resume/route";
import { POST as cancelRoute } from "@/app/api/campaigns/[campaignId]/qualification/company/cancel/route";
import { POST as retryRoute } from "@/app/api/campaigns/[campaignId]/qualification/company/retry/route";
import { GET as resultsRoute } from "@/app/api/campaigns/[campaignId]/qualification/company/results/route";
import { GET as resultDetailRoute } from "@/app/api/campaigns/[campaignId]/qualification/company/results/[resultId]/route";

function geminiJson(score = 86, status = "STRONG_FIT") {
  return JSON.stringify({
    companyFitStatus: status,
    companyFitScore: score,
    confidence: "HIGH",
    verdict: "Company matches approved ICP.",
    reasoningSummary: "Observed vertical and employee count fall within approved ICP bounds.",
    criterionEvaluations: [
      {
        criterionName: "Industry Fit",
        criterionType: "industry",
        result: "MATCH",
        explanation: "Observed industry matches target B2B SaaS.",
        evidence: "industry: B2B SaaS",
        confidence: "HIGH",
      },
    ],
    positiveSignals: ["B2B SaaS profile"],
    negativeSignals: [],
    missingInformation: [],
    supportingEvidence: [
      {
        claim: "B2B SaaS vertical",
        sourceField: "industry",
        observedValue: "B2B SaaS",
        basis: "observed",
      },
    ],
    disqualificationReasons: [],
    uncertaintyNotes: "Core attributes were observed.",
  });
}

describe("Company qualification reliability hardening, crash recovery, and API authorization", () => {
  beforeEach(() => {
    mockState.callerWorkspaceId = "ws_1";
    mockState.campaigns = [
      { id: "cmp_1", workspaceId: "ws_1", name: "Primary Campaign" },
      { id: "cmp_foreign", workspaceId: "ws_2", name: "Other Tenant Campaign" },
    ];
    mockState.approvedIcpCampaigns = new Set(["cmp_1", "cmp_foreign"]);
    mockState.approvedPromptCampaigns = new Set(["cmp_1", "cmp_foreign"]);
    mockState.identities = [];
    mockState.jobs = [];
    mockState.items = [];
    mockState.leads = [
      {
        id: "l1",
        campaignId: "cmp_1",
        importJobId: "imp_cmp_1",
        sourceRowNumber: 1,
        preprocessingStatus: "VALID",
        companyName: "Acme Cloud",
        companyDomain: "acmecloud.io",
        companyDescription: "B2B cloud billing",
        industry: "B2B SaaS",
        employeeCount: "200",
        location: "US",
        originalData: {},
        companyIdentityId: null,
      },
      {
        id: "l2",
        campaignId: "cmp_1",
        importJobId: "imp_cmp_1",
        sourceRowNumber: 2,
        preprocessingStatus: "VALID",
        companyName: "Bravo Ledger",
        companyDomain: "bravoledger.com",
        companyDescription: "FinTech accounting",
        industry: "FinTech",
        employeeCount: "180",
        location: "US",
        originalData: {},
        companyIdentityId: null,
      },
      {
        id: "l3",
        campaignId: "cmp_1",
        importJobId: "imp_cmp_1",
        sourceRowNumber: 3,
        preprocessingStatus: "VALID",
        companyName: "Cedar Data",
        companyDomain: "cedardata.ai",
        companyDescription: "B2B SaaS analytics",
        industry: "B2B SaaS",
        employeeCount: "300",
        location: "US",
        originalData: {},
        companyIdentityId: null,
      },
    ];
  });

  it("handles manual pause mid-batch, persists PAUSED, prevents unresumed process bypass, and resumes from checkpoint", async () => {
    mockState.leads.push(
      {
        id: "l4",
        campaignId: "cmp_1",
        importJobId: "imp_cmp_1",
        sourceRowNumber: 4,
        preprocessingStatus: "VALID",
        companyName: "Delta Cloud",
        companyDomain: "deltacloud.dev",
        companyDescription: "Cloud security SaaS",
        industry: "B2B SaaS",
        employeeCount: "220",
        location: "US",
        originalData: {},
        companyIdentityId: null,
      },
      {
        id: "l5",
        campaignId: "cmp_1",
        importJobId: "imp_cmp_1",
        sourceRowNumber: 5,
        preprocessingStatus: "VALID",
        companyName: "Echo Treasury",
        companyDomain: "echotreasury.com",
        companyDescription: "Corporate treasury",
        industry: "FinTech",
        employeeCount: "310",
        location: "US",
        originalData: {},
        companyIdentityId: null,
      }
    );

    const started = await startCompanyQualificationJob("cmp_1", "ws_1", { batchSize: 5 });
    const jobId = started.job!.id;

    // Pause during in-flight concurrency (3 active workers out of 5 items)
    let calls = 0;
    let firstPauseTriggered = false;
    const transport: GeminiTransport = {
      async generateJsonText() {
        calls += 1;
        if (!firstPauseTriggered) {
          firstPauseTriggered = true;
          // Operator clicks Pause while the active concurrency window is in-flight
          await pauseCompanyQualificationJob("cmp_1", "ws_1", jobId);
        }
        return { text: geminiJson(82, "STRONG_FIT") };
      },
    };

    const pausedResult = await processCompanyQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      transport,
    });

    // In-flight evaluations finished safely while remaining unstarted items stopped and returned to PENDING
    expect(pausedResult.job?.status).toBe("PAUSED");
    expect(pausedResult.job?.pauseRequested).toBe(true);
    expect(pausedResult.job?.cancelRequested).toBe(false);
    expect(pausedResult.job?.successfulCompanies).toBe(3);
    expect(pausedResult.job?.breakdown.PENDING).toBe(2);
    const completedSoFar = pausedResult.job!.successfulCompanies;

    // Calling process directly while PAUSED must NOT evaluate new companies
    const beforeBypassCalls = calls;
    const bypassed = await processCompanyQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      transport,
    });
    expect(calls).toBe(beforeBypassCalls);
    expect(bypassed.job?.status).toBe("PAUSED");

    // Duplicate job start must be rejected while PAUSED
    await expect(startCompanyQualificationJob("cmp_1", "ws_1")).rejects.toThrowError(
      QualificationJobConflictError
    );

    // Resume explicitly -> clears pauseRequested cleanly and finishes only remaining pending items
    const resumed = await resumeCompanyQualificationJob("cmp_1", "ws_1", jobId);
    expect(resumed.job?.status).toBe("PENDING");
    expect(resumed.job?.pauseRequested).toBe(false);

    let resumeCalls = 0;
    const finalStatus = await processCompanyQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      transport: {
        async generateJsonText() {
          resumeCalls += 1;
          return { text: geminiJson(88, "STRONG_FIT") };
        },
      },
    });

    expect(resumeCalls).toBe(5 - completedSoFar);
    expect(finalStatus.job?.status).toBe("COMPLETED");
    expect(finalStatus.job?.successfulCompanies).toBe(5);
    expect(finalStatus.job?.lastCompletedCheckpoint).toBe(5);
  });

  it("recovers orphaned PROCESSING records after crash/lease expiration and blocks stale worker overwrites", async () => {
    const started = await startCompanyQualificationJob("cmp_1", "ws_1", { batchSize: 3 });
    const jobId = started.job!.id;

    // Simulate Worker A claiming company 1 & 2, committing company 1, then crashing while company 2 stays PROCESSING and lock expired
    mockState.items[0]!.status = "COMPLETED";
    mockState.items[0]!.fitStatus = "STRONG_FIT";
    mockState.items[0]!.score = 84;
    mockState.items[1]!.status = "PROCESSING";
    mockState.jobs[0]!.status = "RUNNING";
    mockState.jobs[0]!.activeLockId = "dead-worker-a";
    mockState.jobs[0]!.lockExpiresAt = new Date(Date.now() - 10_000);

    const evaluatedNames: string[] = [];
    const recoveredStatus = await processCompanyQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      transport: {
        async generateJsonText(req) {
          evaluatedNames.push(req.contents);
          return { text: geminiJson(79, "STRONG_FIT") };
        },
      },
    });

    // Company 1 (COMPLETED) was NOT re-evaluated; orphaned PROCESSING Company 2 and Company 3 WERE recovered and completed!
    expect(evaluatedNames).toHaveLength(2);
    expect(evaluatedNames.some((c) => c.includes("Acme Cloud"))).toBe(false);
    expect(evaluatedNames.some((c) => c.includes("Bravo Ledger"))).toBe(true);
    expect(evaluatedNames.some((c) => c.includes("Cedar Data"))).toBe(true);
    expect(recoveredStatus.job?.status).toBe("COMPLETED");
    expect(recoveredStatus.job?.successfulCompanies).toBe(3);

    // Now simulate stale Worker A losing its lease mid-Gemini-call while Worker B takes over
    const started2 = await startCompanyQualificationJob("cmp_1", "ws_1", { batchSize: 1 });
    const job2Id = started2.job!.id;

    const staleTransport: GeminiTransport = {
      async generateJsonText() {
        // Worker B acquires/steals the expired lease while Worker A is waiting on Gemini
        const job2 = mockState.jobs.find((j) => j.id === job2Id)!;
        job2.activeLockId = "worker-b-lease";
        job2.lockExpiresAt = new Date(Date.now() + 60_000);
        // Suppose Worker B already evaluated item 1 as POOR_FIT score 20
        const item1 = mockState.items.find((i) => i.jobId === job2Id && i.sequenceNumber === 1)!;
        item1.status = "COMPLETED";
        item1.fitStatus = "POOR_FIT";
        item1.score = 20;
        return { text: geminiJson(99, "STRONG_FIT") };
      },
    };

    await expect(
      processCompanyQualificationChunk({
        campaignId: "cmp_1",
        workspaceId: "ws_1",
        jobId: job2Id,
        transport: staleTransport,
      })
    ).rejects.toThrowError(QualificationJobConflictError);

    // Stale Worker A MUST NOT overwrite Worker B's POOR_FIT score 20 result!
    const preserved = mockState.items.find((i) => i.jobId === job2Id && i.sequenceNumber === 1)!;
    expect(preserved.fitStatus).toBe("POOR_FIT");
    expect(preserved.score).toBe(20);
  });

  it("enforces all API route authorization, invalid pagination, pause/resume/cancel, and retry edge cases", async () => {
    // 1. Missing campaign -> 404
    const resMissing = await statusRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_none/qualification/company/status"),
      { params: Promise.resolve({ campaignId: "cmp_none" }) }
    );
    expect(resMissing.status).toBe(404);

    // 2. Invalid campaign scope (belongs to ws_2, caller is ws_1) -> 404 across endpoints
    const resForeignStatus = await statusRoute(
      new NextRequest(
        "http://localhost:3000/api/campaigns/cmp_foreign/qualification/company/status"
      ),
      { params: Promise.resolve({ campaignId: "cmp_foreign" }) }
    );
    expect(resForeignStatus.status).toBe(404);

    // 3. Missing approved ICP -> 422
    mockState.approvedIcpCampaigns.delete("cmp_1");
    const resNoIcp = await startRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/company/start", {
        method: "POST",
        body: "{}",
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resNoIcp.status).toBe(422);
    mockState.approvedIcpCampaigns.add("cmp_1");

    // 4. Missing approved prompt -> 422
    mockState.approvedPromptCampaigns.delete("cmp_1");
    const resNoPrompt = await startRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/company/start", {
        method: "POST",
        body: "{}",
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resNoPrompt.status).toBe(422);
    mockState.approvedPromptCampaigns.add("cmp_1");

    // Start valid job
    const resStart = await startRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/company/start", {
        method: "POST",
        body: "{}",
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resStart.status).toBe(201);
    const job1Id = ((await resStart.json()) as { data: { job: { id: string } } }).data.job.id;

    // 5. Duplicate job start -> 409
    const resDupStart = await startRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/company/start", {
        method: "POST",
        body: "{}",
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resDupStart.status).toBe(409);

    // 6. Manual pause via route -> 200 PAUSED; concurrent resume while active lock held -> 409
    const resPause = await pauseRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/company/pause", {
        method: "POST",
        body: JSON.stringify({ jobId: job1Id }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resPause.status).toBe(200);

    mockState.jobs[0]!.activeLockId = "active-worker";
    mockState.jobs[0]!.lockExpiresAt = new Date(Date.now() + 30_000);
    const resResumeLocked = await resumeRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/company/resume", {
        method: "POST",
        body: JSON.stringify({ jobId: job1Id }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resResumeLocked.status).toBe(409);

    // 7. Retry while processing -> 409
    const resRetryLocked = await retryRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/company/retry", {
        method: "POST",
        body: JSON.stringify({ jobId: job1Id }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resRetryLocked.status).toBe(409);

    // Release lock -> Resume succeeds (200)
    mockState.jobs[0]!.activeLockId = null;
    mockState.jobs[0]!.lockExpiresAt = null;
    const resResume = await resumeRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/company/resume", {
        method: "POST",
        body: JSON.stringify({ jobId: job1Id }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resResume.status).toBe(200);

    // 8. Quota exhaustion pause + Retry after quota exhaustion preserves prior successes
    let itemNum = 0;
    const quotaTransport: GeminiTransport = {
      async generateJsonText() {
        itemNum += 1;
        if (itemNum === 2) {
          throw Object.assign(new Error("Exceeded your current quota"), { status: 429 });
        }
        return { text: geminiJson(81, "STRONG_FIT") };
      },
    };
    const quotaPaused = await processCompanyQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId: job1Id,
      batchSize: 2,
      transport: quotaTransport,
    });
    expect(quotaPaused.job?.status).toBe("PAUSED");
    expect(quotaPaused.job?.failedCompanies).toBe(1);

    const resRetryQuota = await retryRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/company/retry", {
        method: "POST",
        body: JSON.stringify({ jobId: job1Id }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resRetryQuota.status).toBe(200);

    // 9. Cancel route -> CANCELLED; cannot resume cancelled job -> 409; cannot cancel twice -> 409
    const resCancel = await cancelRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/qualification/company/cancel", {
        method: "POST",
        body: JSON.stringify({ jobId: job1Id }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resCancel.status).toBe(200);
    await expect(resumeCompanyQualificationJob("cmp_1", "ws_1", job1Id)).rejects.toThrowError(
      QualificationJobConflictError
    );
    await expect(cancelCompanyQualificationJob("cmp_1", "ws_1", job1Id)).rejects.toThrowError(
      QualificationJobConflictError
    );
    await expect(retryFailedCompanyQualifications("cmp_1", "ws_1", job1Id)).rejects.toThrowError(
      QualificationJobConflictError
    );

    // 10. Invalid pagination -> 400
    for (const badQuery of ["page=0", "page=-2", "page=abc", "pageSize=500"]) {
      const resBadPage = await resultsRoute(
        new NextRequest(
          `http://localhost:3000/api/campaigns/cmp_1/qualification/company/results?${badQuery}`
        ),
        { params: Promise.resolve({ campaignId: "cmp_1" }) }
      );
      expect(resBadPage.status).toBe(400);
    }

    // 11. Unauthorized / cross-campaign result & job access -> 404
    const foreignItemId = mockState.items[0]!.id;
    const resForeignResult = await resultDetailRoute(
      new NextRequest(
        `http://localhost:3000/api/campaigns/cmp_other/qualification/company/results/${foreignItemId}`
      ),
      { params: Promise.resolve({ campaignId: "cmp_other", resultId: foreignItemId }) }
    );
    expect(resForeignResult.status).toBe(404);

    // Also switch caller workspace to ws_2 and verify access to cmp_1 result fails with 404
    mockState.callerWorkspaceId = "ws_2";
    const resCrossTenantResult = await resultDetailRoute(
      new NextRequest(
        `http://localhost:3000/api/campaigns/cmp_1/qualification/company/results/${foreignItemId}`
      ),
      { params: Promise.resolve({ campaignId: "cmp_1", resultId: foreignItemId }) }
    );
    expect(resCrossTenantResult.status).toBe(404);
  });
});
