import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import {
  QualificationJobConflictError,
  processCompanyQualificationChunk,
} from "@/features/qualification/server/company-qualification-service";
import { processTitleQualificationChunk } from "@/features/qualification/server/title-qualification-service";
import { processPostFitValidationChunk } from "@/features/validation/server/post-fit-validation-service";
import { processFinalQualificationChunk } from "@/features/final/server/final-qualification-service";

export type WorkerAuthResult =
  { ok: true } | { ok: false; status: 401 | 503; code: string; message: string };

/**
 * Authenticates incoming cron/scheduler requests against WORKER_CRON_SECRET or CRON_SECRET
 * using SHA-256 constant-time digest comparison to prevent timing side-channels.
 */
export function verifyWorkerAuthorizationHeader(authHeader: string | null): WorkerAuthResult {
  const env = getServerEnv();
  const configuredSecret = env.WORKER_CRON_SECRET || env.CRON_SECRET;

  if (!configuredSecret) {
    return {
      ok: false,
      status: 503,
      code: "WORKER_SECRET_NOT_CONFIGURED",
      message:
        "Internal worker endpoint requires WORKER_CRON_SECRET or CRON_SECRET to be configured.",
    };
  }

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Missing or malformed Bearer authorization header.",
    };
  }

  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Empty worker bearer token.",
    };
  }

  const expectedDigest = crypto.createHash("sha256").update(configuredSecret).digest();
  const providedDigest = crypto.createHash("sha256").update(provided).digest();

  if (!crypto.timingSafeEqual(expectedDigest, providedDigest)) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Invalid worker bearer token.",
    };
  }

  return { ok: true };
}

export interface WorkerTickStageSummary {
  inspected: number;
  advanced: number;
  conflictsSkipped: number;
  errors: Array<{ jobId: string; message: string }>;
}

export interface WorkerTickResult {
  executedAt: string;
  stages: {
    companyQualification: WorkerTickStageSummary;
    titleQualification: WorkerTickStageSummary;
    postFitValidation: WorkerTickStageSummary;
    finalQualification: WorkerTickStageSummary;
  };
}

async function advanceStageJobs(params: {
  findCandidates: () => Promise<Array<{ id: string; campaignId: string; workspaceId: string }>>;
  processOne: (job: { id: string; campaignId: string; workspaceId: string }) => Promise<unknown>;
}): Promise<WorkerTickStageSummary> {
  const candidates = await params.findCandidates();
  const summary: WorkerTickStageSummary = {
    inspected: candidates.length,
    advanced: 0,
    conflictsSkipped: 0,
    errors: [],
  };

  for (const job of candidates) {
    try {
      await params.processOne(job);
      summary.advanced += 1;
    } catch (err) {
      if (err instanceof QualificationJobConflictError) {
        summary.conflictsSkipped += 1;
      } else {
        summary.errors.push({
          jobId: job.id,
          message: err instanceof Error ? err.message : "Worker chunk failed unexpectedly.",
        });
      }
    }
  }

  return summary;
}

/**
 * Advances active non-paused, non-cancelled, unlocked (or lease-expired) jobs
 * across all four qualification pipeline stages using bounded chunks per tick.
 */
export async function runWorkerTick(options?: {
  maxJobsPerStage?: number;
}): Promise<WorkerTickResult> {
  const db = getDb();
  const now = new Date();
  const limit = Math.max(1, Math.min(options?.maxJobsPerStage ?? 3, 10));

  const eligibleWhere = {
    status: { in: ["PENDING", "RUNNING"] as ("PENDING" | "RUNNING")[] },
    pauseRequested: false,
    cancelRequested: false,
    OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
  };

  const [companyQualification, titleQualification, postFitValidation, finalQualification] =
    await Promise.all([
      advanceStageJobs({
        async findCandidates() {
          const rows = await db.companyQualificationJob.findMany({
            where: eligibleWhere,
            orderBy: { updatedAt: "asc" },
            take: limit,
            select: {
              id: true,
              campaignId: true,
              campaign: { select: { workspaceId: true } },
            },
          });
          return rows.map((r) => ({
            id: r.id,
            campaignId: r.campaignId,
            workspaceId: r.campaign.workspaceId,
          }));
        },
        processOne: (j) =>
          processCompanyQualificationChunk({
            campaignId: j.campaignId,
            workspaceId: j.workspaceId,
            jobId: j.id,
          }),
      }),
      advanceStageJobs({
        async findCandidates() {
          const rows = await db.titleQualificationJob.findMany({
            where: eligibleWhere,
            orderBy: { updatedAt: "asc" },
            take: limit,
            select: {
              id: true,
              campaignId: true,
              campaign: { select: { workspaceId: true } },
            },
          });
          return rows.map((r) => ({
            id: r.id,
            campaignId: r.campaignId,
            workspaceId: r.campaign.workspaceId,
          }));
        },
        processOne: (j) =>
          processTitleQualificationChunk({
            campaignId: j.campaignId,
            workspaceId: j.workspaceId,
            jobId: j.id,
          }),
      }),
      advanceStageJobs({
        async findCandidates() {
          const rows = await db.postFitValidationJob.findMany({
            where: eligibleWhere,
            orderBy: { updatedAt: "asc" },
            take: limit,
            select: {
              id: true,
              campaignId: true,
              campaign: { select: { workspaceId: true } },
            },
          });
          return rows.map((r) => ({
            id: r.id,
            campaignId: r.campaignId,
            workspaceId: r.campaign.workspaceId,
          }));
        },
        processOne: (j) =>
          processPostFitValidationChunk({
            campaignId: j.campaignId,
            workspaceId: j.workspaceId,
            jobId: j.id,
          }),
      }),
      advanceStageJobs({
        async findCandidates() {
          const rows = await db.finalQualificationJob.findMany({
            where: eligibleWhere,
            orderBy: { updatedAt: "asc" },
            take: limit,
            select: {
              id: true,
              campaignId: true,
              campaign: { select: { workspaceId: true } },
            },
          });
          return rows.map((r) => ({
            id: r.id,
            campaignId: r.campaignId,
            workspaceId: r.campaign.workspaceId,
          }));
        },
        processOne: (j) =>
          processFinalQualificationChunk({
            campaignId: j.campaignId,
            workspaceId: j.workspaceId,
            jobId: j.id,
          }),
      }),
    ]);

  return {
    executedAt: now.toISOString(),
    stages: {
      companyQualification,
      titleQualification,
      postFitValidation,
      finalQualification,
    },
  };
}
