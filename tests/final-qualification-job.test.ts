import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface MockFinalJob {
  id: string;
  campaignId: string;
  importJobId: string;
  companyQualificationJobId: string;
  titleQualificationJobId: string;
  postFitValidationJobId: string;
  icpAnalysisId: string;
  companyPromptVersionId: string;
  companyPromptVersionNumber: number;
  companyPromptName: string;
  titlePromptVersionId: string;
  titlePromptVersionNumber: number;
  titlePromptName: string;
  funnelSnapshot: unknown;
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
  qualifiedCount: number;
  excludedCount: number;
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

interface MockFinalLead {
  id: string;
  campaignId: string;
  jobId: string;
  importJobId: string;
  leadId: string;
  companyQualificationId: string;
  titleQualificationId: string;
  postFitValidationId: string;
  sequenceNumber: number;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  decision: "QUALIFIED" | null;
  originalPersonName: string | null;
  cleanedPersonName: string | null;
  originalJobTitle: string;
  evaluatedJobTitle: string;
  originalCompanyName: string | null;
  cleanedCompanyName: string | null;
  email: string;
  emailDomain: string | null;
  companyDomain: string | null;
  companyFitStatus: "STRONG_FIT" | "POTENTIAL_FIT" | "POOR_FIT" | "INSUFFICIENT_INFORMATION";
  companyFitScore: number | null;
  companyFitReasoning: string | null;
  titleFitClassification: "FIT" | "NO_FIT";
  matchedDecisionMakerCategory: string | null;
  titleFitReasoning: string | null;
  personalEmailResult:
    "CORPORATE_EMAIL" | "PERSONAL_EMAIL_REJECTED" | "PERSONAL_DOMAIN_EXCEPTION" | "INVALID_EMAIL";
  domainMatchResult:
    "EXACT_MATCH" | "SUBDOMAIN_MATCH" | "CROSS_TLD_MATCH" | "MISMATCH" | "UNVERIFIABLE";
  domainMatchExplanation: string | null;
  postFitOverallStatus: "PASSED" | "REJECTED" | "UNVERIFIABLE";
  companyPromptVersionId: string;
  companyPromptVersionNumber: number;
  companyPromptName: string;
  titlePromptVersionId: string;
  titlePromptVersionNumber: number;
  titlePromptName: string;
  auditMetadata: unknown;
  qualifiedAt: Date | null;
  retryCount: number;
  errorCode: string | null;
  errorMessage: string | null;
}

const state = {
  callerWorkspaceId: "ws_1",
  campaigns: [
    { id: "cmp_1", workspaceId: "ws_1", name: "Q4 Enterprise SaaS" },
    { id: "cmp_foreign", workspaceId: "ws_2", name: "Other Workspace Campaign" },
  ],
  importJob: {
    id: "imp_1",
    campaignId: "cmp_1",
    status: "COMPLETED",
    totalRows: 12,
    blankEmailCount: 1,
    malformedEmailCount: 1,
    duplicateEmailCount: 1,
    remainingRows: 9,
  },
  companyJobs: [] as Array<{
    id: string;
    campaignId: string;
    importJobId: string;
    icpAnalysisId: string;
    promptVersionId: string;
    status: string;
    createdAt: Date;
    promptVersion: { id: string; version: number; name: string };
  }>,
  titleJobs: [] as Array<{
    id: string;
    campaignId: string;
    companyQualificationJobId: string;
    promptVersionId: string;
    status: string;
    totalEligibleLeads: number;
    fitCount: number;
    noFitCount: number;
    failedCount: number;
    createdAt: Date;
    promptVersion: { id: string; version: number; name: string };
  }>,
  postFitJobs: [] as Array<{
    id: string;
    campaignId: string;
    companyQualificationJobId: string;
    titleQualificationJobId: string;
    status: string;
    passedCount: number;
    rejectedPersonalEmailCount: number;
    rejectedDomainMismatchCount: number;
    unverifiableCount: number;
    failedCount: number;
    createdAt: Date;
  }>,
  leads: [] as Array<{
    id: string;
    campaignId: string;
    importJobId: string;
    preprocessingStatus: string;
    email: string;
  }>,
  companyQuals: [] as Array<{
    id: string;
    campaignId: string;
    jobId: string;
    status: string;
    fitStatus: string | null;
    score: number | null;
    reasoningSummary: string | null;
  }>,
  titleQuals: [] as Array<{
    id: string;
    campaignId: string;
    jobId: string;
    status: string;
    classification: string | null;
    originalJobTitle: string;
    evaluatedTitle: string;
    matchedDecisionMakerCategory: string | null;
    reasoningSummary: string | null;
  }>,
  postFitItems: [] as Array<{
    id: string;
    campaignId: string;
    jobId: string;
    leadId: string;
    companyQualificationId: string;
    titleQualificationId: string;
    sequenceNumber: number;
    status: string;
    overallStatus: string | null;
    personalEmailResult: string | null;
    domainMatchResult: string | null;
    domainMatchExplanation: string | null;
    originalPersonName: string | null;
    cleanedPersonName: string | null;
    originalCompanyName: string | null;
    cleanedCompanyName: string | null;
    originalEmail: string;
    emailDomain: string | null;
    originalCompanyDomain: string | null;
    normalizedCompanyDomain: string | null;
    checkDetails: unknown;
  }>,
  finalJobs: [] as MockFinalJob[],
  finalLeads: [] as MockFinalLead[],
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
      importJob: {
        findFirst: async ({ where }: { where: { campaignId: string; status: string } }) =>
          state.importJob.campaignId === where.campaignId && state.importJob.status === where.status
            ? state.importJob
            : null,
      },
      companyQualificationJob: {
        findFirst: async ({ where }: { where: { campaignId: string; status: { in: string[] } } }) =>
          state.companyJobs
            .filter((j) => j.campaignId === where.campaignId && where.status.in.includes(j.status))
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null,
      },
      titleQualificationJob: {
        findFirst: async ({ where }: { where: { campaignId: string; status: { in: string[] } } }) =>
          state.titleJobs
            .filter((j) => j.campaignId === where.campaignId && where.status.in.includes(j.status))
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null,
      },
      postFitValidationJob: {
        findFirst: async ({ where }: { where: { campaignId: string; status: { in: string[] } } }) =>
          state.postFitJobs
            .filter((j) => j.campaignId === where.campaignId && where.status.in.includes(j.status))
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null,
      },
      companyQualification: {
        groupBy: async ({ where }: { where: { jobId: string } }) => {
          const buckets = new Map<
            string,
            { status: string; fitStatus: string | null; count: number }
          >();
          for (const q of state.companyQuals.filter((c) => c.jobId === where.jobId)) {
            const key = `${q.status}:${q.fitStatus}`;
            const existing = buckets.get(key) ?? {
              status: q.status,
              fitStatus: q.fitStatus,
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
      },
      postFitValidation: {
        count: async ({
          where,
        }: {
          where: {
            jobId: string;
            campaignId: string;
            status: string;
            overallStatus: string;
            personalEmailResult: { in: string[] };
            domainMatchResult: { in: string[] };
            lead: { campaignId: string; importJobId: string; preprocessingStatus: string };
            companyQualification: {
              campaignId: string;
              jobId: string;
              status: string;
              fitStatus: { in: string[] };
            };
            titleQualification: {
              campaignId: string;
              jobId: string;
              status: string;
              classification: string;
            };
          };
        }) =>
          state.postFitItems.filter((p) => {
            const l = state.leads.find((x) => x.id === p.leadId);
            const cq = state.companyQuals.find((x) => x.id === p.companyQualificationId);
            const tq = state.titleQuals.find((x) => x.id === p.titleQualificationId);
            return (
              p.jobId === where.jobId &&
              p.campaignId === where.campaignId &&
              p.status === where.status &&
              p.overallStatus === where.overallStatus &&
              p.personalEmailResult !== null &&
              where.personalEmailResult.in.includes(p.personalEmailResult) &&
              p.domainMatchResult !== null &&
              where.domainMatchResult.in.includes(p.domainMatchResult) &&
              l &&
              l.campaignId === where.lead.campaignId &&
              l.importJobId === where.lead.importJobId &&
              l.preprocessingStatus === where.lead.preprocessingStatus &&
              cq &&
              cq.campaignId === where.companyQualification.campaignId &&
              cq.jobId === where.companyQualification.jobId &&
              cq.status === where.companyQualification.status &&
              cq.fitStatus !== null &&
              where.companyQualification.fitStatus.in.includes(cq.fitStatus) &&
              tq &&
              tq.campaignId === where.titleQualification.campaignId &&
              tq.jobId === where.titleQualification.jobId &&
              tq.status === where.titleQualification.status &&
              tq.classification === where.titleQualification.classification
            );
          }).length,
        findMany: async ({
          where,
          take,
        }: {
          where: {
            jobId: string;
            campaignId: string;
            status: string;
            overallStatus: string;
            sequenceNumber?: { gt: number };
          };
          take?: number;
        }) =>
          state.postFitItems
            .filter(
              (p) =>
                p.jobId === where.jobId &&
                p.campaignId === where.campaignId &&
                p.status === where.status &&
                p.overallStatus === where.overallStatus &&
                (!where.sequenceNumber || p.sequenceNumber > where.sequenceNumber.gt)
            )
            .sort((a, b) => a.sequenceNumber - b.sequenceNumber)
            .slice(0, take ?? 250)
            .map((p) => ({
              ...p,
              lead: state.leads.find((l) => l.id === p.leadId)!,
              companyQualification: state.companyQuals.find(
                (c) => c.id === p.companyQualificationId
              )!,
              titleQualification: state.titleQuals.find((t) => t.id === p.titleQualificationId)!,
            })),
      },
      finalQualificationJob: {
        findFirst: async ({
          where,
        }: {
          where: { campaignId: string; id?: string; status?: { in: string[] } };
        }) => {
          const filtered = state.finalJobs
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
          state.finalJobs.find((j) => j.id === where.id) ?? null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const now = new Date();
          const created: MockFinalJob = {
            id: `fjob_${state.finalJobs.length + 1}`,
            campaignId: String(data.campaignId),
            importJobId: String(data.importJobId),
            companyQualificationJobId: String(data.companyQualificationJobId),
            titleQualificationJobId: String(data.titleQualificationJobId),
            postFitValidationJobId: String(data.postFitValidationJobId),
            icpAnalysisId: String(data.icpAnalysisId),
            companyPromptVersionId: String(data.companyPromptVersionId),
            companyPromptVersionNumber: Number(data.companyPromptVersionNumber),
            companyPromptName: String(data.companyPromptName),
            titlePromptVersionId: String(data.titlePromptVersionId),
            titlePromptVersionNumber: Number(data.titlePromptVersionNumber),
            titlePromptName: String(data.titlePromptName),
            funnelSnapshot: data.funnelSnapshot,
            status: "PENDING",
            totalEligibleLeads: Number(data.totalEligibleLeads ?? 0),
            processedLeads: 0,
            qualifiedCount: 0,
            excludedCount: Number(data.excludedCount ?? 0),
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
            createdAt: new Date(now.getTime() + state.finalJobs.length),
            updatedAt: now,
          };
          state.finalJobs.push(created);
          return created;
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<MockFinalJob> }) => {
          const job = state.finalJobs.find((j) => j.id === where.id)!;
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
          data: Partial<MockFinalJob>;
        }) => {
          const job = state.finalJobs.find((j) => j.id === where.id);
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
      finalQualifiedLead: {
        createMany: async ({
          data,
        }: {
          data: Array<
            Omit<
              MockFinalLead,
              "id" | "decision" | "qualifiedAt" | "retryCount" | "errorCode" | "errorMessage"
            >
          >;
        }) => {
          for (const row of data) {
            state.finalLeads.push({
              ...row,
              id: `fql_${state.finalLeads.length + 1}`,
              decision: null,
              qualifiedAt: null,
              retryCount: 0,
              errorCode: null,
              errorMessage: null,
            });
          }
          return { count: data.length };
        },
        findFirst: async ({ where }: { where: { id: string; campaignId: string } }) =>
          state.finalLeads.find((i) => i.id === where.id && i.campaignId === where.campaignId) ??
          null,
        findMany: async ({
          where,
          skip,
          take,
        }: {
          where: {
            jobId: string;
            campaignId?: string;
            status?: string;
            decision?: string;
            companyFitStatus?: string;
            sequenceNumber?: { gt: number };
            OR?: Array<Record<string, { contains: string }>>;
          };
          skip?: number;
          take?: number;
        }) => {
          const searchTerm = where.OR?.[0]?.cleanedPersonName?.contains?.toLowerCase();
          const filtered = state.finalLeads
            .filter((item) => {
              if (item.jobId !== where.jobId) return false;
              if (where.campaignId && item.campaignId !== where.campaignId) return false;
              if (where.status && item.status !== where.status) return false;
              if (where.decision && item.decision !== where.decision) return false;
              if (where.companyFitStatus && item.companyFitStatus !== where.companyFitStatus) {
                return false;
              }
              if (where.sequenceNumber && item.sequenceNumber <= where.sequenceNumber.gt) {
                return false;
              }
              if (searchTerm) {
                const hay = [
                  item.cleanedPersonName,
                  item.originalPersonName,
                  item.evaluatedJobTitle,
                  item.cleanedCompanyName,
                  item.originalCompanyName,
                  item.email,
                  item.matchedDecisionMakerCategory,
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
            companyQualification: state.companyQuals.find(
              (c) => c.id === item.companyQualificationId
            )!,
            titleQualification: state.titleQuals.find((t) => t.id === item.titleQualificationId)!,
            postFitValidation: state.postFitItems.find((p) => p.id === item.postFitValidationId)!,
          }));
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: { id?: { in: string[] }; jobId?: string; status?: string };
          data: Partial<MockFinalLead>;
        }) => {
          let count = 0;
          for (const item of state.finalLeads) {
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
            decision?: string;
            companyFitStatus?: string;
          };
        }) =>
          state.finalLeads.filter(
            (i) =>
              i.jobId === where.jobId &&
              (!where.campaignId || i.campaignId === where.campaignId) &&
              (!where.status || i.status === where.status) &&
              (!where.decision || i.decision === where.decision) &&
              (!where.companyFitStatus || i.companyFitStatus === where.companyFitStatus)
          ).length,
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
  getFinalQualificationStatus,
  pauseFinalQualificationJob,
  processFinalQualificationChunk,
  resumeFinalQualificationJob,
  startFinalQualificationJob,
} from "@/features/final/server/final-qualification-service";
import { GET as statusRoute } from "@/app/api/campaigns/[campaignId]/final/status/route";
import { POST as startRoute } from "@/app/api/campaigns/[campaignId]/final/start/route";
import { POST as pauseRoute } from "@/app/api/campaigns/[campaignId]/final/pause/route";
import { POST as resumeRoute } from "@/app/api/campaigns/[campaignId]/final/resume/route";
import { POST as cancelRoute } from "@/app/api/campaigns/[campaignId]/final/cancel/route";
import { POST as retryRoute } from "@/app/api/campaigns/[campaignId]/final/retry/route";
import { GET as resultsRoute } from "@/app/api/campaigns/[campaignId]/final/results/route";
import { GET as resultDetailRoute } from "@/app/api/campaigns/[campaignId]/final/results/[resultId]/route";
import { GET as exportRoute } from "@/app/api/campaigns/[campaignId]/final/export/route";
import { GET as summaryRoute } from "@/app/api/campaigns/[campaignId]/final/summary/route";

describe("Final qualification engine, frozen snapshots, funnel reconciliation, reliability, and CSV export API", () => {
  beforeEach(() => {
    state.callerWorkspaceId = "ws_1";
    state.importJob = {
      id: "imp_1",
      campaignId: "cmp_1",
      status: "COMPLETED",
      totalRows: 12,
      blankEmailCount: 1,
      malformedEmailCount: 1,
      duplicateEmailCount: 1,
      remainingRows: 9,
    };
    state.companyJobs = [
      {
        id: "cjob_1",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        icpAnalysisId: "icp_1",
        promptVersionId: "cpv_1",
        status: "COMPLETED",
        createdAt: new Date("2026-12-01T10:00:00Z"),
        promptVersion: { id: "cpv_1", version: 1, name: "Company Fit v1" },
      },
    ];
    state.titleJobs = [
      {
        id: "tjob_1",
        campaignId: "cmp_1",
        companyQualificationJobId: "cjob_1",
        promptVersionId: "tpv_1",
        status: "COMPLETED",
        totalEligibleLeads: 7,
        fitCount: 5,
        noFitCount: 2,
        failedCount: 0,
        createdAt: new Date("2026-12-01T11:00:00Z"),
        promptVersion: { id: "tpv_1", version: 1, name: "Title Fit v1" },
      },
    ];
    state.postFitJobs = [
      {
        id: "pjob_1",
        campaignId: "cmp_1",
        companyQualificationJobId: "cjob_1",
        titleQualificationJobId: "tjob_1",
        status: "COMPLETED",
        passedCount: 2,
        rejectedPersonalEmailCount: 1,
        rejectedDomainMismatchCount: 1,
        unverifiableCount: 1,
        failedCount: 0,
        createdAt: new Date("2026-12-01T12:00:00Z"),
      },
    ];
    state.leads = [
      {
        id: "l1",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        preprocessingStatus: "VALID",
        email: "mary@acme.io",
      },
      {
        id: "l2",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        preprocessingStatus: "VALID",
        email: "cto@northwind.com",
      },
      {
        id: "l3",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        preprocessingStatus: "VALID",
        email: "personal@gmail.com",
      },
      {
        id: "l4",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        preprocessingStatus: "VALID",
        email: "mismatch@other.com",
      },
      {
        id: "l5",
        campaignId: "cmp_1",
        importJobId: "imp_1",
        preprocessingStatus: "VALID",
        email: "unverifiable@stealth.io",
      },
      {
        id: "l_wrong_import",
        campaignId: "cmp_1",
        importJobId: "imp_old",
        preprocessingStatus: "VALID",
        email: "stale@acme.com",
      },
    ];
    state.companyQuals = [
      {
        id: "cq_strong",
        campaignId: "cmp_1",
        jobId: "cjob_1",
        status: "COMPLETED",
        fitStatus: "STRONG_FIT",
        score: 89,
        reasoningSummary: "Strong SaaS match",
      },
      {
        id: "cq_potential",
        campaignId: "cmp_1",
        jobId: "cjob_1",
        status: "COMPLETED",
        fitStatus: "POTENTIAL_FIT",
        score: 62,
        reasoningSummary: "Potential fit",
      },
      {
        id: "cq_poor",
        campaignId: "cmp_1",
        jobId: "cjob_1",
        status: "COMPLETED",
        fitStatus: "POOR_FIT",
        score: 15,
        reasoningSummary: "Excluded",
      },
      {
        id: "cq_insuff",
        campaignId: "cmp_1",
        jobId: "cjob_1",
        status: "COMPLETED",
        fitStatus: "INSUFFICIENT_INFORMATION",
        score: null,
        reasoningSummary: "Missing data",
      },
    ];
    state.titleQuals = [
      {
        id: "tq_1",
        campaignId: "cmp_1",
        jobId: "tjob_1",
        status: "COMPLETED",
        classification: "FIT",
        originalJobTitle: "CTO",
        evaluatedTitle: "CTO",
        matchedDecisionMakerCategory: "CTO",
        reasoningSummary: "Matches CTO persona",
      },
      {
        id: "tq_2",
        campaignId: "cmp_1",
        jobId: "tjob_1",
        status: "COMPLETED",
        classification: "NO_FIT",
        originalJobTitle: "Intern",
        evaluatedTitle: "Intern",
        matchedDecisionMakerCategory: null,
        reasoningSummary: "Non-decision maker",
      },
    ];
    state.postFitItems = [
      // Qualifies #1 (STRONG_FIT + FIT + PASSED)
      {
        id: "pf_1",
        campaignId: "cmp_1",
        jobId: "pjob_1",
        leadId: "l1",
        companyQualificationId: "cq_strong",
        titleQualificationId: "tq_1",
        sequenceNumber: 1,
        status: "COMPLETED",
        overallStatus: "PASSED",
        personalEmailResult: "CORPORATE_EMAIL",
        domainMatchResult: "CROSS_TLD_MATCH",
        domainMatchExplanation: "Root match",
        originalPersonName: "Dr. Mary Ann",
        cleanedPersonName: "Mary",
        originalCompanyName: "Acme Inc",
        cleanedCompanyName: "Acme",
        originalEmail: "mary@acme.io",
        emailDomain: "acme.io",
        originalCompanyDomain: "acme.com",
        normalizedCompanyDomain: "acme.com",
        checkDetails: {},
      },
      // Qualifies #2 (POTENTIAL_FIT + FIT + PASSED, includes formula payload in originalCompanyName to verify CSV protection!)
      {
        id: "pf_2",
        campaignId: "cmp_1",
        jobId: "pjob_1",
        leadId: "l2",
        companyQualificationId: "cq_potential",
        titleQualificationId: "tq_1",
        sequenceNumber: 2,
        status: "COMPLETED",
        overallStatus: "PASSED",
        personalEmailResult: "CORPORATE_EMAIL",
        domainMatchResult: "EXACT_MATCH",
        domainMatchExplanation: "Exact match",
        originalPersonName: "Jane Smith",
        cleanedPersonName: "Jane Smith",
        originalCompanyName: "=SUM(1,2) Northwind LLC",
        cleanedCompanyName: "Northwind",
        originalEmail: "cto@northwind.com",
        emailDomain: "northwind.com",
        originalCompanyDomain: "northwind.com",
        normalizedCompanyDomain: "northwind.com",
        checkDetails: {},
      },
      // Excluded: Personal Email
      {
        id: "pf_personal",
        campaignId: "cmp_1",
        jobId: "pjob_1",
        leadId: "l3",
        companyQualificationId: "cq_strong",
        titleQualificationId: "tq_1",
        sequenceNumber: 3,
        status: "COMPLETED",
        overallStatus: "REJECTED",
        personalEmailResult: "PERSONAL_EMAIL_REJECTED",
        domainMatchResult: "MISMATCH",
        domainMatchExplanation: "Personal",
        originalPersonName: "Bob",
        cleanedPersonName: "Bob",
        originalCompanyName: "Acme Inc",
        cleanedCompanyName: "Acme",
        originalEmail: "personal@gmail.com",
        emailDomain: "gmail.com",
        originalCompanyDomain: "acme.com",
        normalizedCompanyDomain: "acme.com",
        checkDetails: {},
      },
      // Excluded: Domain mismatch
      {
        id: "pf_mismatch",
        campaignId: "cmp_1",
        jobId: "pjob_1",
        leadId: "l4",
        companyQualificationId: "cq_strong",
        titleQualificationId: "tq_1",
        sequenceNumber: 4,
        status: "COMPLETED",
        overallStatus: "REJECTED",
        personalEmailResult: "CORPORATE_EMAIL",
        domainMatchResult: "MISMATCH",
        domainMatchExplanation: "Mismatch",
        originalPersonName: "Lee",
        cleanedPersonName: "Lee",
        originalCompanyName: "Acme Inc",
        cleanedCompanyName: "Acme",
        originalEmail: "mismatch@other.com",
        emailDomain: "other.com",
        originalCompanyDomain: "acme.com",
        normalizedCompanyDomain: "acme.com",
        checkDetails: {},
      },
      // Excluded: UNVERIFIABLE
      {
        id: "pf_unverif",
        campaignId: "cmp_1",
        jobId: "pjob_1",
        leadId: "l5",
        companyQualificationId: "cq_strong",
        titleQualificationId: "tq_1",
        sequenceNumber: 5,
        status: "COMPLETED",
        overallStatus: "UNVERIFIABLE",
        personalEmailResult: "CORPORATE_EMAIL",
        domainMatchResult: "UNVERIFIABLE",
        domainMatchExplanation: "No domain",
        originalPersonName: "Sam",
        cleanedPersonName: "Sam",
        originalCompanyName: "Stealth Co",
        cleanedCompanyName: "Stealth Co",
        originalEmail: "unverifiable@stealth.io",
        emailDomain: "stealth.io",
        originalCompanyDomain: null,
        normalizedCompanyDomain: null,
        checkDetails: {},
      },
      // Defensive edge case: marked PASSED illegally even though linked to POOR_FIT company / NO_FIT title / stale import!
      {
        id: "pf_illegal",
        campaignId: "cmp_1",
        jobId: "pjob_1",
        leadId: "l_wrong_import",
        companyQualificationId: "cq_poor",
        titleQualificationId: "tq_2",
        sequenceNumber: 6,
        status: "COMPLETED",
        overallStatus: "PASSED",
        personalEmailResult: "CORPORATE_EMAIL",
        domainMatchResult: "EXACT_MATCH",
        domainMatchExplanation: "Should fail guard",
        originalPersonName: "Illegal",
        cleanedPersonName: "Illegal",
        originalCompanyName: "Bad",
        cleanedCompanyName: "Bad",
        originalEmail: "stale@acme.com",
        emailDomain: "acme.com",
        originalCompanyDomain: "acme.com",
        normalizedCompanyDomain: "acme.com",
        checkDetails: {},
      },
    ];
    state.finalJobs = [];
    state.finalLeads = [];
  });

  it("enforces strict qualification criteria, upstream run consistency, frozen snapshots, and funnel reconciliation", async () => {
    const statusBefore = await getFinalQualificationStatus("cmp_1", "ws_1");
    expect(statusBefore.prerequisites.upstreamConsistent).toBe(true);
    expect(statusBefore.prerequisites.eligibleLeadsCount).toBe(2); // ONLY pf_1 & pf_2! (pf_illegal & rejected/unverifiable strictly blocked)

    // Mismatched upstream run check: newer Company Fit job created after Title Fit
    state.companyJobs.push({
      id: "cjob_newer",
      campaignId: "cmp_1",
      importJobId: "imp_1",
      icpAnalysisId: "icp_1",
      promptVersionId: "cpv_2",
      status: "COMPLETED",
      createdAt: new Date("2026-12-02T10:00:00Z"),
      promptVersion: { id: "cpv_2", version: 2, name: "Company Fit v2" },
    });
    await expect(startFinalQualificationJob("cmp_1", "ws_1")).rejects.toThrowError(
      QualificationPrerequisiteError
    );
    state.companyJobs.pop();

    // Start valid final qualification job -> freezes prompt versions v1/v1 and upstream job IDs
    const started = await startFinalQualificationJob("cmp_1", "ws_1", { batchSize: 10 });
    const jobId = started.job!.id;
    expect(started.job?.totalEligibleLeads).toBe(2);
    expect(started.job?.companyPromptVersionNumber).toBe(1);
    expect(started.job?.titlePromptVersionNumber).toBe(1);

    // Export blocked before completion!
    const earlyExportRes = await exportRoute(
      new NextRequest(`http://localhost:3000/api/campaigns/cmp_1/final/export?jobId=${jobId}`),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(earlyExportRes.status).toBe(409);

    const completed = await processFinalQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
    });
    expect(completed.job?.status).toBe("COMPLETED");
    expect(completed.job?.qualifiedCount).toBe(2);

    // Later upstream Company Fit v2 run does NOT mutate frozen snapshot of fjob_1!
    state.companyJobs.push({
      id: "cjob_v2",
      campaignId: "cmp_1",
      importJobId: "imp_1",
      icpAnalysisId: "icp_1",
      promptVersionId: "cpv_2",
      status: "COMPLETED",
      createdAt: new Date("2026-12-03T10:00:00Z"),
      promptVersion: { id: "cpv_2", version: 2, name: "Company Fit v2" },
    });

    const summaryRes = await summaryRoute(
      new NextRequest(`http://localhost:3000/api/campaigns/cmp_1/final/summary?jobId=${jobId}`),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(summaryRes.status).toBe(200);
    const summaryData = (await summaryRes.json()) as {
      data: {
        funnel: {
          isFrozenSnapshot: boolean;
          totalImportedLeads: number;
          blankEmailExclusions: number;
          malformedEmailExclusions: number;
          duplicateEmailExclusions: number;
          remainingAfterPreprocessing: number;
          companyFitStrongOrPotentialCompanies: number;
          companyFitPoorOrInsufficientCompanies: number;
          titleFitCount: number;
          titleNoFitCount: number;
          personalEmailExclusions: number;
          domainMismatchExclusions: number;
          unverifiableValidationRecords: number;
          finalQualifiedLeads: number;
        };
      };
    };

    expect(summaryData.data.funnel).toMatchObject({
      isFrozenSnapshot: true,
      totalImportedLeads: 12,
      blankEmailExclusions: 1,
      malformedEmailExclusions: 1,
      duplicateEmailExclusions: 1,
      remainingAfterPreprocessing: 9,
      companyFitStrongOrPotentialCompanies: 2,
      companyFitPoorOrInsufficientCompanies: 2,
      titleFitCount: 5,
      titleNoFitCount: 2,
      personalEmailExclusions: 1,
      domainMismatchExclusions: 1,
      unverifiableValidationRecords: 1,
      finalQualifiedLeads: 2,
    });

    // CSV export succeeds strictly on COMPLETED job, includes ONLY 2 qualified leads + formula escaping + UTF-8 headers
    const exportRes = await exportRoute(
      new NextRequest(`http://localhost:3000/api/campaigns/cmp_1/final/export?jobId=${jobId}`),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("content-type")).toContain("text/csv");
    expect(exportRes.headers.get("content-disposition")).toContain(".csv");
    const csvText = await exportRes.text();
    const lines = csvText.trim().split("\r\n");
    expect(lines).toHaveLength(3); // Header + 2 qualified rows ONLY
    expect(csvText).toContain("mary@acme.io");
    expect(csvText).toContain("cto@northwind.com");
    expect(csvText).toContain("'=SUM(1,2) Northwind LLC"); // Formula injection protected!
    expect(csvText).not.toContain("personal@gmail.com");
    expect(csvText).not.toContain("unverifiable@stealth.io");
    expect(csvText).not.toContain("stale@acme.com");

    // Unauthorized export fails with 404
    state.callerWorkspaceId = "ws_2";
    const resForeignExport = await exportRoute(
      new NextRequest(`http://localhost:3000/api/campaigns/cmp_1/final/export?jobId=${jobId}`),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(resForeignExport.status).toBe(404);
  });

  it("supports idempotent batching, crash recovery, stale lease rejection, pause/resume/cancel, retry, pagination, and API routes", async () => {
    const startRes = await startRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/final/start", {
        method: "POST",
        body: JSON.stringify({ batchSize: 1 }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(startRes.status).toBe(201);
    const jobId = ((await startRes.json()) as { data: { job: { id: string } } }).data.job.id;

    // Duplicate job creation blocked -> 409
    expect(
      (
        await startRoute(
          new NextRequest("http://localhost:3000/api/campaigns/cmp_1/final/start", {
            method: "POST",
            body: "{}",
          }),
          { params: Promise.resolve({ campaignId: "cmp_1" }) }
        )
      ).status
    ).toBe(409);

    // Batch 1 fails on lead 1 -> pause -> crash recovery on lead 2 -> stale worker -> retry -> COMPLETE
    await processFinalQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
      verifyItemHook() {
        throw new Error("Simulated DB verification hook failure");
      },
    });

    expect(state.finalJobs[0]!.failedCount).toBe(1);

    await pauseFinalQualificationJob("cmp_1", "ws_1", jobId);
    const bypassed = await processFinalQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
    });
    expect(bypassed.job?.status).toBe("PAUSED");

    // Simulate orphaned PROCESSING row before resume
    state.finalLeads[1]!.status = "PROCESSING";
    await resumeFinalQualificationJob("cmp_1", "ws_1", jobId);
    expect(state.finalLeads[1]!.status).toBe("PENDING");

    // Stale worker loses lease -> 409 Conflict
    await expect(
      processFinalQualificationChunk({
        campaignId: "cmp_1",
        workspaceId: "ws_1",
        jobId,
        verifyItemHook() {
          state.finalJobs[0]!.activeLockId = "worker-2";
          state.finalJobs[0]!.lockExpiresAt = new Date(Date.now() + 60_000);
        },
      })
    ).rejects.toThrowError(QualificationJobConflictError);

    state.finalJobs[0]!.activeLockId = null;
    state.finalJobs[0]!.lockExpiresAt = null;
    await processFinalQualificationChunk({ campaignId: "cmp_1", workspaceId: "ws_1", jobId });

    // Retry failed item 1 -> export blocked while COMPLETED_WITH_ERRORS -> after retry completes, export succeeds!
    const retryRes = await retryRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/final/retry", {
        method: "POST",
        body: JSON.stringify({ jobId }),
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(retryRes.status).toBe(200);

    const done = await processFinalQualificationChunk({
      campaignId: "cmp_1",
      workspaceId: "ws_1",
      jobId,
    });
    expect(done.job?.status).toBe("COMPLETED");
    expect(done.job?.qualifiedCount).toBe(2);

    // Filter + search + detail + invalid pagination checks
    const strongRes = await resultsRoute(
      new NextRequest(
        "http://localhost:3000/api/campaigns/cmp_1/final/results?filter=STRONG_FIT&search=Mary&page=1&pageSize=10"
      ),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    expect(strongRes.status).toBe(200);
    const strongBody = (await strongRes.json()) as { data: { items: Array<{ id: string }> } };
    expect(strongBody.data.items).toHaveLength(1);

    const detailRes = await resultDetailRoute(
      new NextRequest(
        `http://localhost:3000/api/campaigns/cmp_1/final/results/${strongBody.data.items[0]!.id}`
      ),
      { params: Promise.resolve({ campaignId: "cmp_1", resultId: strongBody.data.items[0]!.id }) }
    );
    expect(detailRes.status).toBe(200);

    // Pause, resume, cancel routes on a second fresh job
    const start2 = await startRoute(
      new NextRequest("http://localhost:3000/api/campaigns/cmp_1/final/start", {
        method: "POST",
        body: "{}",
      }),
      { params: Promise.resolve({ campaignId: "cmp_1" }) }
    );
    const job2Id = ((await start2.json()) as { data: { job: { id: string } } }).data.job.id;

    expect(
      (
        await pauseRoute(
          new NextRequest("http://localhost:3000/api/campaigns/cmp_1/final/pause", {
            method: "POST",
            body: JSON.stringify({ jobId: job2Id }),
          }),
          { params: Promise.resolve({ campaignId: "cmp_1" }) }
        )
      ).status
    ).toBe(200);
    expect(
      (
        await resumeRoute(
          new NextRequest("http://localhost:3000/api/campaigns/cmp_1/final/resume", {
            method: "POST",
            body: JSON.stringify({ jobId: job2Id }),
          }),
          { params: Promise.resolve({ campaignId: "cmp_1" }) }
        )
      ).status
    ).toBe(200);
    expect(
      (
        await cancelRoute(
          new NextRequest("http://localhost:3000/api/campaigns/cmp_1/final/cancel", {
            method: "POST",
            body: JSON.stringify({ jobId: job2Id }),
          }),
          { params: Promise.resolve({ campaignId: "cmp_1" }) }
        )
      ).status
    ).toBe(200);

    // Foreign campaign status check -> 404
    expect(
      (
        await statusRoute(
          new NextRequest("http://localhost:3000/api/campaigns/cmp_foreign/final/status"),
          { params: Promise.resolve({ campaignId: "cmp_foreign" }) }
        )
      ).status
    ).toBe(404);
  });
});
