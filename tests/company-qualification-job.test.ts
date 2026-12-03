import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { GeminiTransport } from "@/lib/ai/gemini-client";
import type { IcpProfile } from "@/lib/ai/schemas/icp-schema";

const APPROVED_ICP: IcpProfile = {
  companyProfile: {
    summary: "US FinTech and B2B SaaS firms with 100-500 employees.",
    targetIndustries: ["FinTech", "B2B SaaS"],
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
      strongCharacteristics: ["Multi-entity finance"],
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
      personaName: "VP Finance",
      jobTitles: ["VP Finance"],
      seniority: "VP",
      department: "Finance",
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

interface MockCompanyIdentity {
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

interface MockQualItem {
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

interface MockQualJob {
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

const state = {
  workspaceId: "default-workspace",
  icpApproved: true,
  promptVersions: [
    {
      id: "pv_1",
      version: 1,
      name: "Company Fit v1",
      content: "Evaluate US FinTech companies v1",
      status: "APPROVED" as "APPROVED" | "ARCHIVED",
    },
  ],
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
  identities: [] as MockCompanyIdentity[],
  jobs: [] as MockQualJob[],
  items: [] as MockQualItem[],
};

vi.mock("@/lib/db", () => ({
  getDb: () => {
    const dbObj = {
      campaign: {
        findFirst: async ({ where }: { where: { id: string; workspaceId: string } }) =>
          where.id === "cmp_1" && where.workspaceId === state.workspaceId
            ? { id: "cmp_1", workspaceId: state.workspaceId, name: "FinTech Outbound" }
            : null,
      },
      icpAnalysis: {
        findUnique: async () =>
          state.icpApproved
            ? { id: "icp_1", status: "APPROVED", approvedProfile: APPROVED_ICP }
            : null,
      },
      evaluationPrompt: {
        findFirst: async () => {
          const approved = state.promptVersions
            .filter((v) => v.status === "APPROVED")
            .sort((a, b) => b.version - a.version);
          return { id: "ep_1", versions: approved };
        },
      },
      importJob: {
        findFirst: async () =>
          state.leads.length > 0
            ? { id: "imp_1", remainingRows: state.leads.length, status: "COMPLETED" }
            : null,
      },
      lead: {
        findMany: async () => state.leads,
        updateMany: async ({
          where,
          data,
        }: {
          where: { id: { in: string[] } };
          data: { companyIdentityId: string };
        }) => {
          for (const lead of state.leads) {
            if (where.id.in.includes(lead.id)) {
              lead.companyIdentityId = data.companyIdentityId;
            }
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
          create: Omit<MockCompanyIdentity, "id">;
          update: Partial<MockCompanyIdentity>;
        }) => {
          const key = where.campaignId_importJobId_identityKey;
          const existing = state.identities.find(
            (c) =>
              c.campaignId === key.campaignId &&
              c.importJobId === key.importJobId &&
              c.identityKey === key.identityKey
          );
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          const created: MockCompanyIdentity = {
            id: `cid_${state.identities.length + 1}`,
            ...create,
          };
          state.identities.push(created);
          return created;
        },
      },
      companyQualificationJob: {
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
          const created: MockQualJob = {
            id: `qjob_${state.jobs.length + 1}`,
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
            createdAt: new Date(now.getTime() + state.jobs.length),
            updatedAt: now,
          };
          state.jobs.push(created);
          return created;
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<MockQualJob> }) => {
          const target = state.jobs.find((j) => j.id === where.id)!;
          Object.assign(target, data, { updatedAt: new Date() });
          return target;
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
          data: Partial<MockQualJob>;
        }) => {
          const target = state.jobs.find((j) => j.id === where.id);
          if (!target) return { count: 0 };

          if (where.activeLockId !== undefined && target.activeLockId !== where.activeLockId) {
            return { count: 0 };
          }
          if (
            where.pauseRequested !== undefined &&
            target.pauseRequested !== where.pauseRequested
          ) {
            return { count: 0 };
          }
          if (
            where.cancelRequested !== undefined &&
            target.cancelRequested !== where.cancelRequested
          ) {
            return { count: 0 };
          }
          if (where.status !== undefined) {
            const allowed = typeof where.status === "string" ? [where.status] : where.status.in;
            if (!allowed.includes(target.status)) {
              return { count: 0 };
            }
          }
          if (where.OR) {
            const now = Date.now();
            const canLock =
              target.activeLockId === null ||
              (target.lockExpiresAt !== null && target.lockExpiresAt.getTime() < now);
            if (!canLock) return { count: 0 };
          }

          Object.assign(target, data, { updatedAt: new Date() });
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
            state.items.push({
              id: `cq_${state.items.length + 1}`,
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
        findMany: async ({
          where,
          take,
        }: {
          where: { jobId: string; status?: string };
          take?: number;
        }) => {
          return state.items
            .filter(
              (item) =>
                item.jobId === where.jobId && (!where.status || item.status === where.status)
            )
            .sort((a, b) => a.sequenceNumber - b.sequenceNumber)
            .slice(0, take ?? 100)
            .map((item) => ({
              ...item,
              companyIdentity: state.identities.find((c) => c.id === item.companyIdentityId)!,
              promptVersion: state.promptVersions.find((v) => v.id === item.promptVersionId)!,
            }));
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: { id?: { in: string[] }; jobId?: string; status?: string };
          data: Partial<MockQualItem>;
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
        update: async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const item = state.items.find((i) => i.id === where.id)!;
          if (
            typeof data.retryCount === "object" &&
            data.retryCount !== null &&
            "increment" in data.retryCount
          ) {
            item.retryCount += Number((data.retryCount as { increment: number }).increment);
            const rest = { ...data };
            delete rest.retryCount;
            Object.assign(item, rest);
          } else {
            Object.assign(item, data);
          }
          return item;
        },
        count: async ({ where }: { where: { jobId: string; status?: string } }) =>
          state.items.filter(
            (i) => i.jobId === where.jobId && (!where.status || i.status === where.status)
          ).length,
        groupBy: async ({ by, where }: { by: string[]; where: { jobId: string } }) => {
          const matching = state.items.filter((i) => i.jobId === where.jobId);
          const buckets = new Map<
            string,
            { status: string; fitStatus: string | null; count: number }
          >();
          for (const item of matching) {
            const key = by.includes("fitStatus") ? `${item.status}:${item.fitStatus}` : item.status;
            const existing = buckets.get(key) ?? {
              status: item.status,
              fitStatus: item.fitStatus,
              count: 0,
            };
            existing.count += 1;
            buckets.set(key, existing);
          }
          return Array.from(buckets.values()).map((b) => ({
            status: b.status,
            fitStatus: b.fitStatus,
            _count: { _all: b.count },
          }));
        },
        aggregate: async ({ where }: { where: { jobId: string; status: { in: string[] } } }) => {
          const seqs = state.items
            .filter((i) => i.jobId === where.jobId && where.status.in.includes(i.status))
            .map((i) => i.sequenceNumber);
          return {
            _max: { sequenceNumber: seqs.length > 0 ? Math.max(...seqs) : null },
          };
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
  cancelCompanyQualificationJob,
  processCompanyQualificationChunk,
  QualificationJobConflictError,
  QualificationPrerequisiteError,
  retryFailedCompanyQualifications,
  startCompanyQualificationJob,
} from "@/features/qualification/server/company-qualification-service";
import { POST as startRouteHandler } from "@/app/api/campaigns/[campaignId]/qualification/company/start/route";
import { GET as statusRouteHandler } from "@/app/api/campaigns/[campaignId]/qualification/company/status/route";

function makeValidGeminiResult(score = 84, status = "STRONG_FIT") {
  return JSON.stringify({
    companyFitStatus: status,
    companyFitScore: score,
    confidence: "HIGH",
    verdict: "Company matches ICP.",
    reasoningSummary: "Matches FinTech and employee headcount criteria.",
    criterionEvaluations: [
      {
        criterionName: "Industry Fit",
        criterionType: "industry",
        result: "MATCH",
        explanation: "FinTech match.",
        evidence: "industry: FinTech",
        confidence: "HIGH",
      },
    ],
    positiveSignals: ["FinTech vertical"],
    negativeSignals: [],
    missingInformation: [],
    supportingEvidence: [
      {
        claim: "FinTech",
        sourceField: "industry",
        observedValue: "FinTech",
        basis: "observed",
      },
    ],
    disqualificationReasons: [],
    uncertaintyNotes: "All fields provided.",
  });
}

describe("Company qualification job lifecycle, checkpoints, retries, and API validation", () => {
  beforeEach(() => {
    state.workspaceId = "default-workspace";
    state.icpApproved = true;
    state.promptVersions = [
      {
        id: "pv_1",
        version: 1,
        name: "Company Fit v1",
        content: "Evaluate US FinTech companies v1",
        status: "APPROVED",
      },
    ];
    state.identities = [];
    state.jobs = [];
    state.items = [];
    state.leads = [
      {
        id: "l1",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 2,
        preprocessingStatus: "VALID",
        companyName: "Alpha Pay",
        companyDomain: "alphapay.com",
        companyDescription: "B2B payments",
        industry: "FinTech",
        employeeCount: "200",
        location: "US",
        originalData: {},
        companyIdentityId: null,
      },
      {
        id: "l2",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 3,
        preprocessingStatus: "VALID",
        companyName: "Alpha Pay Inc",
        companyDomain: "https://www.alphapay.com", // Duplicate company domain!
        companyDescription: null,
        industry: null,
        employeeCount: null,
        location: null,
        originalData: {},
        companyIdentityId: null,
      },
      {
        id: "l3",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 4,
        preprocessingStatus: "VALID",
        companyName: "Beta Ledger",
        companyDomain: "betaledger.io",
        companyDescription: "Treasury SaaS",
        industry: "FinTech",
        employeeCount: "150",
        location: "US",
        originalData: {},
        companyIdentityId: null,
      },
      {
        id: "l4",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        sourceRowNumber: 5,
        preprocessingStatus: "VALID",
        companyName: "Gamma Agency",
        companyDomain: "gammaagency.com",
        companyDescription: "Marketing agency",
        industry: "Marketing",
        employeeCount: "20",
        location: "US",
        originalData: {},
        companyIdentityId: null,
      },
    ];
  });

  it("deduplicates companies on job start, runs bounded chunks, persists checkpoints, and locks prompt version", async () => {
    const startStatus = await startCompanyQualificationJob("cmp_1", "default-workspace", {
      batchSize: 2,
    });

    expect(startStatus.job?.totalCompanies).toBe(3); // 4 leads collapsed into 3 unique companies
    expect(startStatus.job?.promptVersionId).toBe("pv_1");
    expect(startStatus.job?.status).toBe("PENDING");

    // Duplicate start while active must fail with 409 Conflict
    await expect(startCompanyQualificationJob("cmp_1", "default-workspace")).rejects.toThrowError(
      QualificationJobConflictError
    );

    // Approve a newer prompt v2 mid-job — running job MUST keep using v1!
    state.promptVersions[0]!.status = "ARCHIVED";
    state.promptVersions.push({
      id: "pv_2",
      version: 2,
      name: "Company Fit v2",
      content: "Evaluate US FinTech companies v2",
      status: "APPROVED",
    });

    let promptsSeen: string[] = [];
    const transport: GeminiTransport = {
      async generateJsonText(req) {
        promptsSeen.push(req.contents);
        return { text: makeValidGeminiResult() };
      },
    };

    // Chunk 1 (2 of 3 companies)
    const afterChunk1 = await processCompanyQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "default-workspace",
      transport,
    });

    expect(afterChunk1.job?.processedCompanies).toBe(2);
    expect(afterChunk1.job?.currentBatch).toBe(1);
    expect(afterChunk1.job?.lastCompletedCheckpoint).toBe(2);
    expect(afterChunk1.job?.status).toBe("RUNNING");
    expect(promptsSeen.every((c) => c.includes("v1"))).toBe(true);

    // Chunk 2 (remaining 1 company) — resumes cleanly without repeating chunk 1
    promptsSeen = [];
    const afterChunk2 = await processCompanyQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "default-workspace",
      transport,
    });

    expect(promptsSeen).toHaveLength(1);
    expect(afterChunk2.job?.processedCompanies).toBe(3);
    expect(afterChunk2.job?.successfulCompanies).toBe(3);
    expect(afterChunk2.job?.status).toBe("COMPLETED");
    expect(afterChunk2.job?.promptVersionId).toBe("pv_1");
  });

  it("isolates failed companies and retries only failed evaluations without repeating successes", async () => {
    await startCompanyQualificationJob("cmp_1", "default-workspace", { batchSize: 3 });

    let evaluatedCalls = 0;
    const flakyTransport: GeminiTransport = {
      async generateJsonText(req) {
        evaluatedCalls += 1;
        if (req.contents.includes("Beta Ledger")) {
          throw Object.assign(new Error("Invalid API key or provider error"), { status: 403 });
        }
        return { text: makeValidGeminiResult() };
      },
    };

    const partial = await processCompanyQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "default-workspace",
      transport: flakyTransport,
    });

    expect(evaluatedCalls).toBe(3);
    expect(partial.job?.status).toBe("COMPLETED_WITH_ERRORS");
    expect(partial.job?.successfulCompanies).toBe(2);
    expect(partial.job?.failedCompanies).toBe(1);

    // Retry only failed companies
    const retriedState = await retryFailedCompanyQualifications("cmp_1", "default-workspace");
    expect(retriedState.job?.status).toBe("PENDING");
    expect(retriedState.job?.failedCompanies).toBe(0);
    expect(retriedState.job?.successfulCompanies).toBe(2);

    let retryCalls = 0;
    const recoveredTransport: GeminiTransport = {
      async generateJsonText(req) {
        retryCalls += 1;
        expect(req.contents).toContain("Beta Ledger");
        return { text: makeValidGeminiResult(78, "STRONG_FIT") };
      },
    };

    const finalState = await processCompanyQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "default-workspace",
      transport: recoveredTransport,
    });

    expect(retryCalls).toBe(1);
    expect(finalState.job?.status).toBe("COMPLETED");
    expect(finalState.job?.successfulCompanies).toBe(3);
    expect(finalState.job?.failedCompanies).toBe(0);
  });

  it("prevents concurrent chunk execution and supports safe job cancellation", async () => {
    const started = await startCompanyQualificationJob("cmp_1", "default-workspace", {
      batchSize: 2,
    });
    const jobId = started.job!.id;

    // Simulate active lock held by another worker
    state.jobs[0]!.activeLockId = "other-worker";
    state.jobs[0]!.lockExpiresAt = new Date(Date.now() + 60_000);

    await expect(
      processCompanyQualificationChunk({
        campaignId: "cmp_1",
        workspaceId: "default-workspace",
        jobId,
      })
    ).rejects.toThrowError(QualificationJobConflictError);

    // Release lock and cancel
    state.jobs[0]!.activeLockId = null;
    state.jobs[0]!.lockExpiresAt = null;
    const cancelled = await cancelCompanyQualificationJob("cmp_1", "default-workspace", jobId);
    expect(cancelled.job?.status).toBe("CANCELLED");
  });

  it("validates API prerequisites, unknown campaigns, invalid inputs, and workspace scope", async () => {
    // Missing approved ICP
    state.icpApproved = false;
    const reqNoIcp = new NextRequest(
      "http://localhost:3000/api/campaigns/cmp_1/qualification/company/start",
      { method: "POST", body: "{}" }
    );
    const resNoIcp = await startRouteHandler(reqNoIcp, {
      params: Promise.resolve({ campaignId: "cmp_1" }),
    });
    expect(resNoIcp.status).toBe(422);

    // Missing approved Company Fit prompt
    state.icpApproved = true;
    state.promptVersions = [];
    await expect(startCompanyQualificationJob("cmp_1", "default-workspace")).rejects.toThrowError(
      QualificationPrerequisiteError
    );

    // Invalid input JSON
    const reqBadJson = new NextRequest(
      "http://localhost:3000/api/campaigns/cmp_1/qualification/company/start",
      { method: "POST", body: "{bad" }
    );
    const resBadJson = await startRouteHandler(reqBadJson, {
      params: Promise.resolve({ campaignId: "cmp_1" }),
    });
    expect(resBadJson.status).toBe(400);

    // Unknown campaign / unauthorized scope returns 404
    const reqUnknown = new NextRequest(
      "http://localhost:3000/api/campaigns/cmp_unknown/qualification/company/status"
    );
    const resUnknown = await statusRouteHandler(reqUnknown, {
      params: Promise.resolve({ campaignId: "cmp_unknown" }),
    });
    expect(resUnknown.status).toBe(404);
  });
});
