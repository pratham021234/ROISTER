import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface MockPostFitJob {
  id: string;
  campaignId: string;
  companyQualificationJobId: string;
  titleQualificationJobId: string;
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
  passedCount: number;
  rejectedPersonalEmailCount: number;
  rejectedDomainMismatchCount: number;
  unverifiableCount: number;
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

interface MockPostFitItem {
  id: string;
  campaignId: string;
  jobId: string;
  leadId: string;
  companyIdentityId: string;
  companyQualificationId: string;
  titleQualificationId: string;
  sequenceNumber: number;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  originalEmail: string;
  emailDomain: string | null;
  originalCompanyDomain: string | null;
  normalizedCompanyDomain: string | null;
  personalEmailResult:
    | "CORPORATE_EMAIL"
    | "PERSONAL_EMAIL_REJECTED"
    | "PERSONAL_DOMAIN_EXCEPTION"
    | "INVALID_EMAIL"
    | null;
  domainMatchResult:
    "EXACT_MATCH" | "SUBDOMAIN_MATCH" | "CROSS_TLD_MATCH" | "MISMATCH" | "UNVERIFIABLE" | null;
  domainMatchExplanation: string | null;
  originalPersonName: string | null;
  cleanedPersonName: string | null;
  personNameCleanNotes: string | null;
  originalCompanyName: string | null;
  cleanedCompanyName: string | null;
  companyNameCleanNotes: string | null;
  overallStatus: "PASSED" | "REJECTED" | "UNVERIFIABLE" | null;
  rejectionReason: string | null;
  checkDetails: unknown;
  retryCount: number;
  errorCode: string | null;
  errorMessage: string | null;
  validatedAt: Date | null;
}

const state = {
  callerWorkspaceId: "ws_1",
  campaigns: [
    { id: "cmp_1", workspaceId: "ws_1", name: "Post-Fit Test Campaign" },
    { id: "cmp_foreign", workspaceId: "ws_2", name: "Foreign Campaign" },
  ],
  companyQualJobStatus: "COMPLETED" as "COMPLETED" | "RUNNING" | null,
  titleQualJobStatus: "COMPLETED" as "COMPLETED" | "RUNNING" | null,
  leads: [] as Array<{
    id: string;
    fullName: string | null;
    firstName: string | null;
    lastName: string | null;
    email: string;
    companyName: string | null;
    companyDomain: string | null;
    preprocessingStatus: string;
  }>,
  identities: [] as Array<{
    id: string;
    originalName: string | null;
    originalDomain: string | null;
    normalizedDomain: string | null;
  }>,
  companyQuals: [] as Array<{
    id: string;
    status: string;
    fitStatus: string | null;
    score: number | null;
    verdict: string | null;
  }>,
  titleQuals: [] as Array<{
    id: string;
    campaignId: string;
    jobId: string;
    leadId: string;
    companyIdentityId: string;
    companyQualificationId: string;
    sequenceNumber: number;
    status: string;
    classification: "FIT" | "NO_FIT" | null;
    originalJobTitle: string;
    evaluatedTitle: string;
    matchedDecisionMakerCategory: string | null;
  }>,
  jobs: [] as MockPostFitJob[],
  items: [] as MockPostFitItem[],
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
      companyQualificationJob: {
        findFirst: async ({ where }: { where: { campaignId: string } }) => {
          if (where.campaignId !== "cmp_1" || state.companyQualJobStatus !== "COMPLETED") {
            return null;
          }
          return { id: "cjob_1", promptVersion: { version: 1 } };
        },
      },
      titleQualificationJob: {
        findFirst: async ({
          where,
        }: {
          where: { campaignId: string; companyQualificationJobId?: string };
        }) => {
          if (
            where.campaignId !== "cmp_1" ||
            state.titleQualJobStatus !== "COMPLETED" ||
            where.companyQualificationJobId !== "cjob_1"
          ) {
            return null;
          }
          return { id: "tjob_1", promptVersion: { version: 1 } };
        },
      },
      companyQualification: {
        count: async () =>
          state.companyQuals.filter(
            (q) =>
              q.status !== "COMPLETED" ||
              (q.fitStatus !== "STRONG_FIT" && q.fitStatus !== "POTENTIAL_FIT")
          ).length,
      },
      titleQualification: {
        findMany: async () =>
          state.titleQuals
            .filter((t) => t.campaignId === "cmp_1")
            .sort((a, b) => a.sequenceNumber - b.sequenceNumber)
            .map((t) => ({
              ...t,
              lead: state.leads.find((l) => l.id === t.leadId)!,
              companyIdentity: state.identities.find((c) => c.id === t.companyIdentityId)!,
              companyQualification: state.companyQuals.find(
                (cq) => cq.id === t.companyQualificationId
              )!,
            })),
      },
      postFitValidationJob: {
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
          return filtered[0] ?? null;
        },
        findUnique: async ({ where }: { where: { id: string } }) =>
          state.jobs.find((j) => j.id === where.id) ?? null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const now = new Date();
          const created: MockPostFitJob = {
            id: `pjob_${state.jobs.length + 1}`,
            campaignId: String(data.campaignId),
            companyQualificationJobId: String(data.companyQualificationJobId),
            titleQualificationJobId: String(data.titleQualificationJobId),
            status: "PENDING",
            totalEligibleLeads: Number(data.totalEligibleLeads ?? 0),
            processedLeads: 0,
            passedCount: 0,
            rejectedPersonalEmailCount: 0,
            rejectedDomainMismatchCount: 0,
            unverifiableCount: 0,
            failedCount: 0,
            batchSize: Number(data.batchSize ?? 100),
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
        update: async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<MockPostFitJob>;
        }) => {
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
          data: Partial<MockPostFitJob>;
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
      postFitValidation: {
        createMany: async ({
          data,
        }: {
          data: Array<{
            campaignId: string;
            jobId: string;
            leadId: string;
            companyIdentityId: string;
            companyQualificationId: string;
            titleQualificationId: string;
            sequenceNumber: number;
            status: "PENDING";
            originalEmail: string;
            originalCompanyDomain: string | null;
            originalPersonName: string | null;
            originalCompanyName: string | null;
          }>;
        }) => {
          for (const row of data) {
            state.items.push({
              id: `pfv_${state.items.length + 1}`,
              campaignId: row.campaignId,
              jobId: row.jobId,
              leadId: row.leadId,
              companyIdentityId: row.companyIdentityId,
              companyQualificationId: row.companyQualificationId,
              titleQualificationId: row.titleQualificationId,
              sequenceNumber: row.sequenceNumber,
              status: "PENDING",
              originalEmail: row.originalEmail,
              emailDomain: null,
              originalCompanyDomain: row.originalCompanyDomain,
              normalizedCompanyDomain: null,
              personalEmailResult: null,
              domainMatchResult: null,
              domainMatchExplanation: null,
              originalPersonName: row.originalPersonName,
              cleanedPersonName: null,
              personNameCleanNotes: null,
              originalCompanyName: row.originalCompanyName,
              cleanedCompanyName: null,
              companyNameCleanNotes: null,
              overallStatus: null,
              rejectionReason: null,
              checkDetails: null,
              retryCount: 0,
              errorCode: null,
              errorMessage: null,
              validatedAt: null,
            });
          }
          return { count: data.length };
        },
        findFirst: async ({ where }: { where: { id: string; campaignId: string } }) => {
          const item = state.items.find(
            (i) => i.id === where.id && i.campaignId === where.campaignId
          );
          if (!item) return null;
          return {
            ...item,
            companyQualification: state.companyQuals.find(
              (c) => c.id === item.companyQualificationId
            )!,
            titleQualification: state.titleQuals.find((t) => t.id === item.titleQualificationId)!,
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
            overallStatus?: string;
            rejectionReason?: string | { not: string };
            OR?: Array<Record<string, { contains: string }>>;
          };
          skip?: number;
          take?: number;
        }) => {
          const searchTerm = where.OR?.[0]?.originalEmail?.contains?.toLowerCase();
          const filtered = state.items
            .filter((item) => {
              if (item.jobId !== where.jobId) return false;
              if (where.campaignId && item.campaignId !== where.campaignId) return false;
              if (where.status && item.status !== where.status) return false;
              if (where.overallStatus && item.overallStatus !== where.overallStatus) return false;
              if (typeof where.rejectionReason === "string") {
                if (item.rejectionReason !== where.rejectionReason) return false;
              } else if (where.rejectionReason && typeof where.rejectionReason === "object") {
                if (item.rejectionReason === where.rejectionReason.not) return false;
              }
              if (searchTerm) {
                const hay = [
                  item.originalEmail,
                  item.emailDomain,
                  item.originalPersonName,
                  item.cleanedPersonName,
                  item.originalCompanyName,
                  item.cleanedCompanyName,
                  item.normalizedCompanyDomain,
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
            companyIdentity: state.identities.find((c) => c.id === item.companyIdentityId)!,
          }));
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: { id?: { in: string[] }; jobId?: string; status?: string };
          data: Partial<MockPostFitItem>;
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
          where: {
            jobId: string;
            campaignId?: string;
            status?: string;
            overallStatus?: string;
            rejectionReason?: string | { not: string };
          };
        }) =>
          state.items.filter((i) => {
            if (i.jobId !== where.jobId) return false;
            if (where.campaignId && i.campaignId !== where.campaignId) return false;
            if (where.status && i.status !== where.status) return false;
            if (where.overallStatus && i.overallStatus !== where.overallStatus) return false;
            if (typeof where.rejectionReason === "string") {
              return i.rejectionReason === where.rejectionReason;
            }
            if (where.rejectionReason && typeof where.rejectionReason === "object") {
              return i.rejectionReason !== where.rejectionReason.not;
            }
            return true;
          }).length,
        groupBy: async ({ where }: { by: string[]; where: { jobId: string } }) => {
          const buckets = new Map<
            string,
            {
              status: string;
              overallStatus: string | null;
              rejectionReason: string | null;
              count: number;
            }
          >();
          for (const item of state.items.filter((i) => i.jobId === where.jobId)) {
            const key = `${item.status}:${item.overallStatus}:${item.rejectionReason}`;
            const b = buckets.get(key) ?? {
              status: item.status,
              overallStatus: item.overallStatus,
              rejectionReason: item.rejectionReason,
              count: 0,
            };
            b.count += 1;
            buckets.set(key, b);
          }
          return Array.from(buckets.values()).map((b) => ({
            status: b.status,
            overallStatus: b.overallStatus,
            rejectionReason: b.rejectionReason,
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
  getPostFitValidationStatus,
  pausePostFitValidationJob,
  processPostFitValidationChunk,
  resumePostFitValidationJob,
  runDeterministicPostFitValidation,
  startPostFitValidationJob,
} from "@/features/validation/server/post-fit-validation-service";
import { GET as statusRoute } from "@/app/api/campaigns/[campaignId]/validation/status/route";
import { POST as startRoute } from "@/app/api/campaigns/[campaignId]/validation/start/route";
import { POST as pauseRoute } from "@/app/api/campaigns/[campaignId]/validation/pause/route";
import { POST as resumeRoute } from "@/app/api/campaigns/[campaignId]/validation/resume/route";
import { POST as cancelRoute } from "@/app/api/campaigns/[campaignId]/validation/cancel/route";
import { POST as retryRoute } from "@/app/api/campaigns/[campaignId]/validation/retry/route";
import { GET as resultsRoute } from "@/app/api/campaigns/[campaignId]/validation/results/route";
import { GET as resultDetailRoute } from "@/app/api/campaigns/[campaignId]/validation/results/[resultId]/route";

describe("Post-fit validation job eligibility, reliability, cleaning persistence, and API endpoints", () => {
  beforeEach(() => {
    state.callerWorkspaceId = "ws_1";
    state.companyQualJobStatus = "COMPLETED";
    state.titleQualJobStatus = "COMPLETED";
    state.jobs = [];
    state.items = [];

    state.identities = [
      {
        id: "cid_acme",
        originalName: "Acme Inc",
        originalDomain: "https://www.acme.com",
        normalizedDomain: "acme.com",
      },
      {
        id: "cid_unverifiable",
        originalName: "Stealth Co Ltd.",
        originalDomain: null,
        normalizedDomain: null,
      },
      {
        id: "cid_poor",
        originalName: "Bad Agency LLC",
        originalDomain: "agency.co",
        normalizedDomain: "agency.co",
      },
    ];
    state.companyQuals = [
      {
        id: "cq_acme",
        status: "COMPLETED",
        fitStatus: "STRONG_FIT",
        score: 88,
        verdict: "Strong match",
      },
      {
        id: "cq_unverifiable",
        status: "COMPLETED",
        fitStatus: "POTENTIAL_FIT",
        score: 61,
        verdict: "Potential match",
      },
      { id: "cq_poor", status: "COMPLETED", fitStatus: "POOR_FIT", score: 12, verdict: "Excluded" },
    ];
    state.leads = [
      // Lead 1: Passed corporate email + cross-TLD + Dr. prefix clean -> PASSED
      {
        id: "l1",
        fullName: "Dr. Mary Ann",
        firstName: "Mary",
        lastName: "Ann",
        email: "mary@acme.io",
        companyName: "Acme Inc",
        companyDomain: "acme.com",
        preprocessingStatus: "VALID",
      },
      // Lead 2: Personal gmail -> REJECTED (PERSONAL_EMAIL)
      {
        id: "l2",
        fullName: "Jane Smith",
        firstName: "Jane",
        lastName: "Smith",
        email: "jane@GMAIL.com",
        companyName: "Forceget Supply Chain Logistics - Powered by AI",
        companyDomain: "acme.com",
        preprocessingStatus: "VALID",
      },
      // Lead 3: Unrelated domain -> REJECTED (DOMAIN_MISMATCH)
      {
        id: "l3",
        fullName: "Lee Park",
        firstName: "Lee",
        lastName: "Park",
        email: "lee@otherco.com",
        companyName: "TFWW, Inc (TForce Worldwide)",
        companyDomain: "acme.com",
        preprocessingStatus: "VALID",
      },
      // Lead 4: Missing company domain -> UNVERIFIABLE
      {
        id: "l4",
        fullName: "Prof. John",
        firstName: "John",
        lastName: null,
        email: "john@stealth.io",
        companyName: "Stealth Co Ltd.",
        companyDomain: null,
        preprocessingStatus: "VALID",
      },
      // Lead 5: Title NO_FIT -> excluded from post-fit
      {
        id: "l5",
        fullName: "Sales Guy",
        firstName: "Sales",
        lastName: "Guy",
        email: "sales@acme.com",
        companyName: "Acme Inc",
        companyDomain: "acme.com",
        preprocessingStatus: "VALID",
      },
      // Lead 6: POOR_FIT company -> excluded even if email matches
      {
        id: "l6",
        fullName: "Agency Boss",
        firstName: "Agency",
        lastName: "Boss",
        email: "boss@agency.co",
        companyName: "Bad Agency LLC",
        companyDomain: "agency.co",
        preprocessingStatus: "VALID",
      },
    ];
    state.titleQuals = [
      {
        id: "tq_1",
        campaignId: "cmp_1",
        jobId: "tjob_1",
        leadId: "l1",
        companyIdentityId: "cid_acme",
        companyQualificationId: "cq_acme",
        sequenceNumber: 1,
        status: "COMPLETED",
        classification: "FIT",
        originalJobTitle: "CTO",
        evaluatedTitle: "CTO",
        matchedDecisionMakerCategory: "CTO",
      },
      {
        id: "tq_2",
        campaignId: "cmp_1",
        jobId: "tjob_1",
        leadId: "l2",
        companyIdentityId: "cid_acme",
        companyQualificationId: "cq_acme",
        sequenceNumber: 2,
        status: "COMPLETED",
        classification: "FIT",
        originalJobTitle: "VP Eng",
        evaluatedTitle: "VP Eng",
        matchedDecisionMakerCategory: "VP Engineering",
      },
      {
        id: "tq_3",
        campaignId: "cmp_1",
        jobId: "tjob_1",
        leadId: "l3",
        companyIdentityId: "cid_acme",
        companyQualificationId: "cq_acme",
        sequenceNumber: 3,
        status: "COMPLETED",
        classification: "FIT",
        originalJobTitle: "DevOps Lead",
        evaluatedTitle: "DevOps Lead",
        matchedDecisionMakerCategory: "DevOps Lead",
      },
      {
        id: "tq_4",
        campaignId: "cmp_1",
        jobId: "tjob_1",
        leadId: "l4",
        companyIdentityId: "cid_unverifiable",
        companyQualificationId: "cq_unverifiable",
        sequenceNumber: 4,
        status: "COMPLETED",
        classification: "FIT",
        originalJobTitle: "CTO",
        evaluatedTitle: "CTO",
        matchedDecisionMakerCategory: "CTO",
      },
      {
        id: "tq_5",
        campaignId: "cmp_1",
        jobId: "tjob_1",
        leadId: "l5",
        companyIdentityId: "cid_acme",
        companyQualificationId: "cq_acme",
        sequenceNumber: 5,
        status: "COMPLETED",
        classification: "NO_FIT",
        originalJobTitle: "Sales Rep",
        evaluatedTitle: "Sales Rep",
        matchedDecisionMakerCategory: null,
      },
      {
        id: "tq_6",
        campaignId: "cmp_1",
        jobId: "tjob_1",
        leadId: "l6",
        companyIdentityId: "cid_poor",
        companyQualificationId: "cq_poor",
        sequenceNumber: 6,
        status: "COMPLETED",
        classification: "FIT",
        originalJobTitle: "CEO",
        evaluatedTitle: "CEO",
        matchedDecisionMakerCategory: "CEO",
      },
    ];
  });

  it("enforces post-fit Company Fit + Title Fit eligibility and preserves original lead values", async () => {
    const status = await getPostFitValidationStatus("cmp_1", "ws_1");
    expect(status.prerequisites.eligibleLeadsCount).toBe(4); // ONLY l1..l4!
    expect(status.prerequisites.excludedByCompanyFitCount).toBe(1); // cq_poor excluded
    expect(status.prerequisites.excludedByTitleFitCount).toBe(2); // tq_5 (NO_FIT) & tq_6 (POOR_FIT company)

    // Missing completed Title Fit blocks start
    state.titleQualJobStatus = "RUNNING";
    await expect(startPostFitValidationJob("cmp_1", "ws_1")).rejects.toThrowError(
      QualificationPrerequisiteError
    );
    state.titleQualJobStatus = "COMPLETED";

    const started = await startPostFitValidationJob("cmp_1", "ws_1", { batchSize: 4 });
    const completed = await processPostFitValidationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId: started.job!.id,
    });

    expect(completed.job?.status).toBe("COMPLETED");
    expect(completed.job?.passedCount).toBe(1); // l1
    expect(completed.job?.rejectedPersonalEmailCount).toBe(1); // l2
    expect(completed.job?.rejectedDomainMismatchCount).toBe(1); // l3
    expect(completed.job?.unverifiableCount).toBe(1); // l4

    // Verify original lead values untouched while PostFitValidation holds both original & cleaned values
    expect(state.leads[0]!.fullName).toBe("Dr. Mary Ann");
    expect(state.items[0]!.originalPersonName).toBe("Dr. Mary Ann");
    expect(state.items[0]!.cleanedPersonName).toBe("Mary");
    expect(state.items[1]!.cleanedCompanyName).toBe("Forceget Supply Chain Logistics");
    expect(state.items[2]!.cleanedCompanyName).toBe("TForce Worldwide");
    expect(state.items[3]!.overallStatus).toBe("UNVERIFIABLE");
  });

  it("supports crash recovery, stale worker lease fencing, pause/resume, cancellation, and selective retries", async () => {
    const started = await startPostFitValidationJob("cmp_1", "ws_1", { batchSize: 2 });
    const jobId = started.job!.id;

    // Simulate failure on item 2 in batch 1 -> COMPLETED or RUNNING with 1 FAILED
    let calls = 0;
    const afterChunk1 = await processPostFitValidationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      evaluator(input) {
        calls += 1;
        if (input.leadId === "l2") {
          throw new Error("Simulated transient storage error");
        }
        return runDeterministicPostFitValidation(input);
      },
    });
    expect(calls).toBe(2);
    expect(afterChunk1.job?.status).toBe("RUNNING");
    expect(afterChunk1.job?.passedCount).toBe(1);
    expect(afterChunk1.job?.failedCount).toBe(1);
    expect(afterChunk1.job?.lastCompletedCheckpoint).toBe(2);

    // Pause cleanly -> blocks duplicate start & direct process bypass
    await pausePostFitValidationJob("cmp_1", "ws_1", jobId);
    const bypassCalls = calls;
    const bypassed = await processPostFitValidationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
    });
    expect(calls).toBe(bypassCalls);
    expect(bypassed.job?.status).toBe("PAUSED");

    await expect(startPostFitValidationJob("cmp_1", "ws_1")).rejects.toThrowError(
      QualificationJobConflictError
    );

    // Crash recovery on item 3 stuck in PROCESSING before resume
    state.items[2]!.status = "PROCESSING";
    await resumePostFitValidationJob("cmp_1", "ws_1", jobId);
    expect(state.items[2]!.status).toBe("PENDING");

    // Stale worker detection: lose lease before commit -> must reject with 409 and NOT overwrite
    await expect(
      processPostFitValidationChunk({
        campaignId: "cmp_1",
        workspaceId: "ws_1",
        jobId,
        evaluator(input) {
          state.jobs[0]!.activeLockId = "worker-2";
          state.jobs[0]!.lockExpiresAt = new Date(Date.now() + 60_000);
          return runDeterministicPostFitValidation(input);
        },
      })
    ).rejects.toThrowError(QualificationJobConflictError);

    // Release lease & finish remaining chunk + retry failed l2 cleanly without repeating l1/l3/l4
    state.jobs[0]!.activeLockId = null;
    state.jobs[0]!.lockExpiresAt = null;
    await processPostFitValidationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
    });

    const retriedRes = await retryRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/validation/retry", {
        method: "POST",
        body: JSON.stringify({ jobId }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(retriedRes.status).toBe(200);

    let retryEvaluations = 0;
    const finalStatus = await processPostFitValidationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      evaluator(input) {
        retryEvaluations += 1;
        return runDeterministicPostFitValidation(input);
      },
    });
    expect(retryEvaluations).toBe(1); // ONLY l2 retried!
    expect(finalStatus.job?.status).toBe("COMPLETED");
    expect(finalStatus.job?.failedCount).toBe(0);
  });

  it("enforces API route validation, filtering, pagination, pause/resume/cancel, and cross-campaign authorization", async () => {
    // Unauthorized campaign -> 404
    const resForeign = await statusRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_foreign/validation/status"),
      { params: Promise.resolve({ campaignId: "cmp_foreign" }) }
    );
    expect(resForeign.status).toBe(404);

    const resStart = await startRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/validation/start", {
        method: "POST",
        body: "{}",
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resStart.status).toBe(201);
    const jobId = ((await resStart.json()) as { data: { job: { id: string } } }).data.job.id;

    // Pause -> Resume -> Cancel route lifecycle
    expect(
      (
        await pauseRoute(
          new NextRequest("http://localhost:3000/api/campaigns/cmp_1/validation/pause", {
            method: "POST",
            body: JSON.stringify({ jobId }),
          }),
          { params: Promise.resolve({ campaignId: "cmp_1" }) }
        )
      ).status
    ).toBe(200);

    expect(
      (
        await resumeRoute(
          new NextRequest("http://localhost:3000/api/campaigns/cmp_1/validation/resume", {
            method: "POST",
            body: JSON.stringify({ jobId }),
          }),
          { params: Promise.resolve({ campaignId: "cmp_1" }) }
        )
      ).status
    ).toBe(200);

    // Run validation so results can be filtered/inspected, then verify cancel on terminal vs fresh job
    await processPostFitValidationChunk({ campaignId: "cmp_1", workspaceId: "ws_1", jobId });

    // Filtered pagination & search
    const resPassed = await resultsRoute(
      new NextRequest(
        "http://localhost:3000/api/campaigns/cmp_1/validation/results?filter=PASSED&search=Mary&page=1&pageSize=10"
      ),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resPassed.status).toBe(200);
    const passedPayload = (await resPassed.json()) as {
      data: { items: Array<{ id: string; cleanedPersonName: string }> };
    };
    expect(passedPayload.data.items).toHaveLength(1);
    expect(passedPayload.data.items[0]!.cleanedPersonName).toBe("Mary");

    // Invalid pagination -> 400
    expect(
      (
        await resultsRoute(
          new NextRequest("http://localhost:3000/api/campaigns/cmp_1/validation/results?page=0"),
          { params: Promise.resolve({ campaignId: "cmp_1" }) }
        )
      ).status
    ).toBe(400);

    // Cross-workspace result detail -> 404
    const targetId = passedPayload.data.items[0]!.id;
    state.callerWorkspaceId = "ws_2";
    expect(
      (
        await resultDetailRoute(
          new NextRequest(
            `http://localhost:3000/api/campaigns/cmp_1/validation/results/${targetId}`
          ),
          { params: Promise.resolve({ campaignId: "cmp_1", resultId: targetId }) }
        )
      ).status
    ).toBe(404);

    // Verify cancel rejects already COMPLETED job (409) and cancels PENDING job cleanly
    state.callerWorkspaceId = "ws_1";
    expect(
      (
        await cancelRoute(
          new NextRequest("http://localhost:3000/api/campaigns/cmp_1/validation/cancel", {
            method: "POST",
            body: JSON.stringify({ jobId }),
          }),
          { params: Promise.resolve({ campaignId: "cmp_1" }) }
        )
      ).status
    ).toBe(409);

    const resStart2 = await startRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/validation/start", {
        method: "POST",
        body: "{}",
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resStart2.status).toBe(201);
    const job2Id = ((await resStart2.json()) as { data: { job: { id: string } } }).data.job.id;

    expect(
      (
        await cancelRoute(
          new NextRequest("http://localhost:3000/api/campaigns/cmp_1/validation/cancel", {
            method: "POST",
            body: JSON.stringify({ jobId: job2Id }),
          }),
          { params: Promise.resolve({ campaignId: "cmp_1" }) }
        )
      ).status
    ).toBe(200);
  });
});
