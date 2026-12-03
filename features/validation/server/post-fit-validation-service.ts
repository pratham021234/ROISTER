import crypto from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma/client";
import { POST_FIT_VALIDATION_CONFIG } from "@/lib/config";
import { getDb } from "@/lib/db";
import { requireCampaignForWorkspace } from "@/features/campaigns/server/campaign-service";
import {
  QualificationJobConflictError,
  QualificationNotFoundError,
  QualificationPrerequisiteError,
} from "@/features/qualification/server/company-qualification-service";
import { cleanCompanyName, cleanPersonName } from "@/services/cleaning/name-cleaning";
import { evaluateLeadEmailAndDomain } from "@/services/validation/email-domain-validation";
import type {
  CompanyFitStatus,
  DomainMatchCheckResult,
  PersonalEmailCheckResult,
  PostFitOverallStatus,
  PostFitValidationItemStatus,
  PostFitValidationJobStatus,
  TitleFitClassification,
} from "@/types";

export interface PostFitValidationStatusData {
  campaignId: string;
  campaignName: string;
  prerequisites: {
    companyFitCompleted: boolean;
    companyQualificationJobId: string | null;
    titleFitCompleted: boolean;
    titleQualificationJobId: string | null;
    companyPromptVersionNumber: number | null;
    titlePromptVersionNumber: number | null;
    hasEligibleLeads: boolean;
    eligibleLeadsCount: number;
    excludedByCompanyFitCount: number;
    excludedByTitleFitCount: number;
  };
  job: {
    id: string;
    companyQualificationJobId: string;
    titleQualificationJobId: string;
    status: PostFitValidationJobStatus;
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
    pauseRequested: boolean;
    cancelRequested: boolean;
    errorSummary: string | null;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
    breakdown: {
      PASSED: number;
      PERSONAL_EMAIL: number;
      DOMAIN_MISMATCH: number;
      UNVERIFIABLE: number;
      FAILED: number;
      PENDING: number;
    };
  } | null;
}

export interface PostFitValidationResultSummary {
  id: string;
  jobId: string;
  leadId: string;
  companyIdentityId: string;
  companyQualificationId: string;
  titleQualificationId: string;
  sequenceNumber: number;
  status: PostFitValidationItemStatus;
  originalEmail: string;
  emailDomain: string | null;
  originalCompanyDomain: string | null;
  normalizedCompanyDomain: string | null;
  personalEmailResult: PersonalEmailCheckResult | null;
  domainMatchResult: DomainMatchCheckResult | null;
  domainMatchExplanation: string | null;
  originalPersonName: string | null;
  cleanedPersonName: string | null;
  personNameCleanNotes: string | null;
  originalCompanyName: string | null;
  cleanedCompanyName: string | null;
  companyNameCleanNotes: string | null;
  overallStatus: PostFitOverallStatus | null;
  rejectionReason: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  validatedAt: string | null;
}

export interface PostFitValidationResultDetail extends PostFitValidationResultSummary {
  checkDetails: unknown;
  companyQualification: {
    id: string;
    fitStatus: CompanyFitStatus | null;
    score: number | null;
    verdict: string | null;
  };
  titleQualification: {
    id: string;
    classification: TitleFitClassification | null;
    originalJobTitle: string;
    evaluatedTitle: string;
    matchedDecisionMakerCategory: string | null;
  };
}

export interface PostFitLeadProcessorInput {
  leadId: string;
  email: string;
  companyDomain: string | null;
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
}

export type PostFitItemEvaluator = (input: PostFitLeadProcessorInput) => {
  originalEmail: string;
  emailDomain: string | null;
  originalCompanyDomain: string | null;
  normalizedCompanyDomain: string | null;
  personalEmailResult: PersonalEmailCheckResult;
  domainMatchResult: DomainMatchCheckResult;
  domainMatchExplanation: string;
  originalPersonName: string | null;
  cleanedPersonName: string | null;
  personNameCleanNotes: string;
  originalCompanyName: string | null;
  cleanedCompanyName: string | null;
  companyNameCleanNotes: string;
  overallStatus: PostFitOverallStatus;
  rejectionReason: string | null;
  checkDetails: Record<string, unknown>;
};

export function runDeterministicPostFitValidation(input: PostFitLeadProcessorInput) {
  const emailAndDomain = evaluateLeadEmailAndDomain({
    email: input.email,
    companyDomain: input.companyDomain,
  });

  const personClean = cleanPersonName({
    fullName: input.fullName,
    firstName: input.firstName,
    lastName: input.lastName,
  });

  const companyClean = cleanCompanyName(input.companyName);

  return {
    ...emailAndDomain,
    originalPersonName: personClean.originalName,
    cleanedPersonName: personClean.cleanedName,
    personNameCleanNotes: personClean.notes,
    originalCompanyName: companyClean.originalName,
    cleanedCompanyName: companyClean.cleanedName,
    companyNameCleanNotes: companyClean.notes,
    checkDetails: {
      personalEmail: {
        result: emailAndDomain.personalEmailResult,
        emailDomain: emailAndDomain.emailDomain,
      },
      domainMatch: {
        result: emailAndDomain.domainMatchResult,
        normalizedCompanyDomain: emailAndDomain.normalizedCompanyDomain,
        explanation: emailAndDomain.domainMatchExplanation,
      },
      personCleaning: {
        prefixRemoved: personClean.prefixRemoved,
        symbolRemoved: personClean.symbolRemoved,
        notes: personClean.notes,
      },
      companyCleaning: {
        notes: companyClean.notes,
      },
    },
  };
}

async function computePostFitEligibility(campaignId: string) {
  const db = getDb();

  const completedCompanyJob = await db.companyQualificationJob.findFirst({
    where: {
      campaignId,
      status: { in: ["COMPLETED", "COMPLETED_WITH_ERRORS"] },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      promptVersion: {
        select: { version: true },
      },
    },
  });

  if (!completedCompanyJob) {
    return {
      completedCompanyJob: null,
      completedTitleJob: null,
      eligibleItems: [],
      excludedByCompanyFitCount: 0,
      excludedByTitleFitCount: 0,
    };
  }

  const completedTitleJob = await db.titleQualificationJob.findFirst({
    where: {
      campaignId,
      companyQualificationJobId: completedCompanyJob.id,
      status: { in: ["COMPLETED", "COMPLETED_WITH_ERRORS"] },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      promptVersion: {
        select: { version: true },
      },
    },
  });

  const [excludedByCompanyFitCount, titleResults] = await Promise.all([
    db.companyQualification.count({
      where: {
        jobId: completedCompanyJob.id,
        campaignId,
        OR: [
          { status: { not: "COMPLETED" } },
          { fitStatus: { notIn: ["STRONG_FIT", "POTENTIAL_FIT"] } },
        ],
      },
    }),
    completedTitleJob
      ? db.titleQualification.findMany({
          where: {
            jobId: completedTitleJob.id,
            campaignId,
          },
          orderBy: { sequenceNumber: "asc" },
          include: {
            lead: {
              select: {
                id: true,
                email: true,
                fullName: true,
                firstName: true,
                lastName: true,
                companyName: true,
                companyDomain: true,
                preprocessingStatus: true,
              },
            },
            companyIdentity: {
              select: {
                id: true,
                originalName: true,
                originalDomain: true,
                normalizedDomain: true,
              },
            },
            companyQualification: {
              select: {
                id: true,
                status: true,
                fitStatus: true,
              },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  let excludedByTitleFitCount = 0;
  const eligibleItems: Array<{
    leadId: string;
    companyIdentityId: string;
    companyQualificationId: string;
    titleQualificationId: string;
    originalEmail: string;
    originalCompanyDomain: string | null;
    originalPersonName: string | null;
    originalCompanyName: string | null;
  }> = [];

  for (const row of titleResults) {
    const companyEligible =
      row.companyQualification.status === "COMPLETED" &&
      (row.companyQualification.fitStatus === "STRONG_FIT" ||
        row.companyQualification.fitStatus === "POTENTIAL_FIT");

    const titleEligible = row.status === "COMPLETED" && row.classification === "FIT";
    const leadValid = row.lead.preprocessingStatus === "VALID";

    if (!companyEligible || !titleEligible || !leadValid) {
      excludedByTitleFitCount += 1;
      continue;
    }

    const combinedName =
      row.lead.fullName?.trim() ||
      [row.lead.firstName?.trim(), row.lead.lastName?.trim()].filter(Boolean).join(" ").trim() ||
      null;

    eligibleItems.push({
      leadId: row.leadId,
      companyIdentityId: row.companyIdentityId,
      companyQualificationId: row.companyQualificationId,
      titleQualificationId: row.id,
      originalEmail: row.lead.email?.trim() ?? "",
      originalCompanyDomain:
        row.companyIdentity.originalDomain ??
        row.companyIdentity.normalizedDomain ??
        row.lead.companyDomain ??
        null,
      originalPersonName: combinedName,
      originalCompanyName: row.lead.companyName?.trim() || row.companyIdentity.originalName || null,
    });
  }

  return {
    completedCompanyJob,
    completedTitleJob,
    eligibleItems,
    excludedByCompanyFitCount,
    excludedByTitleFitCount,
  };
}

export async function getPostFitValidationStatus(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<PostFitValidationStatusData> {
  const campaign = await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const [eligibility, job] = await Promise.all([
    computePostFitEligibility(campaignId),
    db.postFitValidationJob.findFirst({
      where: {
        campaignId,
        ...(jobId ? { id: jobId } : {}),
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  if (jobId && !job) {
    throw new QualificationNotFoundError("Post-fit validation job not found for this campaign.");
  }

  let jobSummary: PostFitValidationStatusData["job"] = null;
  if (job) {
    const grouped = await db.postFitValidation.groupBy({
      by: ["status", "overallStatus", "rejectionReason"],
      where: { jobId: job.id },
      _count: { _all: true },
    });

    const breakdown = {
      PASSED: 0,
      PERSONAL_EMAIL: 0,
      DOMAIN_MISMATCH: 0,
      UNVERIFIABLE: 0,
      FAILED: 0,
      PENDING: 0,
    };

    for (const row of grouped) {
      if (row.status === "FAILED") {
        breakdown.FAILED += row._count._all;
      } else if (row.status === "PENDING" || row.status === "PROCESSING") {
        breakdown.PENDING += row._count._all;
      } else if (row.overallStatus === "PASSED") {
        breakdown.PASSED += row._count._all;
      } else if (row.overallStatus === "UNVERIFIABLE") {
        breakdown.UNVERIFIABLE += row._count._all;
      } else if (row.rejectionReason === "PERSONAL_EMAIL") {
        breakdown.PERSONAL_EMAIL += row._count._all;
      } else {
        breakdown.DOMAIN_MISMATCH += row._count._all;
      }
    }

    jobSummary = {
      id: job.id,
      companyQualificationJobId: job.companyQualificationJobId,
      titleQualificationJobId: job.titleQualificationJobId,
      status: job.status,
      totalEligibleLeads: job.totalEligibleLeads,
      processedLeads: job.processedLeads,
      passedCount: job.passedCount,
      rejectedPersonalEmailCount: job.rejectedPersonalEmailCount,
      rejectedDomainMismatchCount: job.rejectedDomainMismatchCount,
      unverifiableCount: job.unverifiableCount,
      failedCount: job.failedCount,
      batchSize: job.batchSize,
      currentBatch: job.currentBatch,
      lastCompletedCheckpoint: job.lastCompletedCheckpoint,
      pauseRequested: job.pauseRequested,
      cancelRequested: job.cancelRequested,
      errorSummary: job.errorSummary,
      startedAt: job.startedAt?.toISOString() ?? null,
      completedAt: job.completedAt?.toISOString() ?? null,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
      breakdown,
    };
  }

  return {
    campaignId: campaign.id,
    campaignName: campaign.name,
    prerequisites: {
      companyFitCompleted: Boolean(eligibility.completedCompanyJob),
      companyQualificationJobId: eligibility.completedCompanyJob?.id ?? null,
      titleFitCompleted: Boolean(eligibility.completedTitleJob),
      titleQualificationJobId: eligibility.completedTitleJob?.id ?? null,
      companyPromptVersionNumber: eligibility.completedCompanyJob?.promptVersion?.version ?? null,
      titlePromptVersionNumber: eligibility.completedTitleJob?.promptVersion?.version ?? null,
      hasEligibleLeads: eligibility.eligibleItems.length > 0,
      eligibleLeadsCount: eligibility.eligibleItems.length,
      excludedByCompanyFitCount: eligibility.excludedByCompanyFitCount,
      excludedByTitleFitCount: eligibility.excludedByTitleFitCount,
    },
    job: jobSummary,
  };
}

export async function startPostFitValidationJob(
  campaignId: string,
  workspaceId: string,
  options?: { batchSize?: number }
): Promise<PostFitValidationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const existingActive = await db.postFitValidationJob.findFirst({
    where: {
      campaignId,
      status: { in: ["PENDING", "RUNNING", "PAUSED"] },
    },
    select: { id: true, status: true },
  });

  if (existingActive) {
    throw new QualificationJobConflictError(
      existingActive.status === "PAUSED"
        ? "A paused post-fit validation job already exists for this campaign. Resume or cancel it before starting a new run."
        : "A post-fit validation job is already pending or running for this campaign."
    );
  }

  const eligibility = await computePostFitEligibility(campaignId);

  if (!eligibility.completedCompanyJob) {
    throw new QualificationPrerequisiteError(
      "Complete Company Fit qualification before running post-fit validation."
    );
  }

  if (!eligibility.completedTitleJob) {
    throw new QualificationPrerequisiteError(
      "Complete Title Fit qualification for the active Company Fit run before running post-fit validation."
    );
  }

  if (eligibility.eligibleItems.length === 0) {
    throw new QualificationPrerequisiteError(
      "No leads passed both Company Fit (Strong/Potential Fit) and Title Fit (FIT) for post-fit validation."
    );
  }

  const companyJobId = eligibility.completedCompanyJob.id;
  const titleJobId = eligibility.completedTitleJob.id;
  const batchSize = options?.batchSize ?? POST_FIT_VALIDATION_CONFIG.batchSize;

  const createdJob = await db.$transaction(async (tx) => {
    const job = await tx.postFitValidationJob.create({
      data: {
        campaignId,
        companyQualificationJobId: companyJobId,
        titleQualificationJobId: titleJobId,
        status: "PENDING",
        totalEligibleLeads: eligibility.eligibleItems.length,
        batchSize,
        pauseRequested: false,
        cancelRequested: false,
      },
    });

    await tx.postFitValidation.createMany({
      data: eligibility.eligibleItems.map((item, index) => ({
        campaignId,
        jobId: job.id,
        leadId: item.leadId,
        companyIdentityId: item.companyIdentityId,
        companyQualificationId: item.companyQualificationId,
        titleQualificationId: item.titleQualificationId,
        sequenceNumber: index + 1,
        status: "PENDING",
        originalEmail: item.originalEmail,
        originalCompanyDomain: item.originalCompanyDomain,
        originalPersonName: item.originalPersonName,
        originalCompanyName: item.originalCompanyName,
      })),
    });

    return job;
  });

  return getPostFitValidationStatus(campaignId, workspaceId, createdJob.id);
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor++;
      const item = items[idx];
      if (item !== undefined) {
        await worker(item);
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, () => next()));
}

export async function processPostFitValidationChunk(params: {
  campaignId: string;
  workspaceId: string;
  jobId?: string;
  batchSize?: number;
  evaluator?: PostFitItemEvaluator;
}): Promise<PostFitValidationStatusData> {
  await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const job = await db.postFitValidationJob.findFirst({
    where: {
      campaignId: params.campaignId,
      ...(params.jobId ? { id: params.jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No post-fit validation job found for this campaign.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED" ||
    job.status === "FAILED"
  ) {
    return getPostFitValidationStatus(params.campaignId, params.workspaceId, job.id);
  }

  const now = new Date();
  const hasLiveLock = Boolean(job.activeLockId && job.lockExpiresAt && job.lockExpiresAt > now);

  if (job.cancelRequested) {
    if (!hasLiveLock) {
      await db.postFitValidationJob.updateMany({
        where: {
          id: job.id,
          OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
        },
        data: {
          status: "CANCELLED",
          pauseRequested: false,
          activeLockId: null,
          lockExpiresAt: null,
        },
      });
    }
    return getPostFitValidationStatus(params.campaignId, params.workspaceId, job.id);
  }

  if (job.status === "PAUSED" || job.pauseRequested) {
    if (job.status !== "PAUSED" && !hasLiveLock) {
      await db.postFitValidationJob.updateMany({
        where: {
          id: job.id,
          OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
        },
        data: {
          status: "PAUSED",
          activeLockId: null,
          lockExpiresAt: null,
        },
      });
    }
    return getPostFitValidationStatus(params.campaignId, params.workspaceId, job.id);
  }

  const lockId = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + POST_FIT_VALIDATION_CONFIG.lockLeaseMs);

  const lockResult = await db.postFitValidationJob.updateMany({
    where: {
      id: job.id,
      status: { in: ["PENDING", "RUNNING"] },
      pauseRequested: false,
      cancelRequested: false,
      OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
    },
    data: {
      activeLockId: lockId,
      lockExpiresAt: expiresAt,
      status: "RUNNING",
      startedAt: job.startedAt ?? now,
      errorSummary: null,
    },
  });

  if (lockResult.count !== 1) {
    const refreshed = await db.postFitValidationJob.findUnique({ where: { id: job.id } });
    if (
      refreshed &&
      (refreshed.status === "PAUSED" ||
        refreshed.pauseRequested ||
        refreshed.cancelRequested ||
        refreshed.status === "CANCELLED" ||
        refreshed.status === "COMPLETED" ||
        refreshed.status === "COMPLETED_WITH_ERRORS")
    ) {
      return getPostFitValidationStatus(params.campaignId, params.workspaceId, job.id);
    }
    throw new QualificationJobConflictError(
      "Another post-fit validation chunk is currently processing for this job."
    );
  }

  let leaseLost = false;
  const evaluator = params.evaluator ?? runDeterministicPostFitValidation;

  try {
    const chunkSize = params.batchSize ?? job.batchSize;

    // Crash recovery: return any orphaned PROCESSING items to PENDING
    await db.postFitValidation.updateMany({
      where: { jobId: job.id, status: "PROCESSING" },
      data: { status: "PENDING" },
    });

    const pendingItems = await db.postFitValidation.findMany({
      where: { jobId: job.id, status: "PENDING" },
      orderBy: { sequenceNumber: "asc" },
      take: chunkSize,
      include: {
        lead: {
          select: {
            fullName: true,
            firstName: true,
            lastName: true,
            email: true,
            companyName: true,
            companyDomain: true,
          },
        },
        companyIdentity: {
          select: {
            originalName: true,
            originalDomain: true,
            normalizedDomain: true,
          },
        },
      },
    });

    if (pendingItems.length > 0) {
      await db.postFitValidation.updateMany({
        where: { id: { in: pendingItems.map((i) => i.id) }, status: "PENDING" },
        data: { status: "PROCESSING" },
      });

      await runWithConcurrency(
        pendingItems,
        POST_FIT_VALIDATION_CONFIG.concurrency,
        async (item) => {
          const liveState = await db.postFitValidationJob.findUnique({
            where: { id: job.id },
            select: {
              activeLockId: true,
              lockExpiresAt: true,
              cancelRequested: true,
              pauseRequested: true,
            },
          });

          if (
            !liveState ||
            liveState.activeLockId !== lockId ||
            (liveState.lockExpiresAt && liveState.lockExpiresAt <= new Date())
          ) {
            leaseLost = true;
            return;
          }

          if (liveState.cancelRequested || liveState.pauseRequested) {
            await db.postFitValidation.updateMany({
              where: { id: { in: [item.id] }, status: "PROCESSING" },
              data: { status: "PENDING" },
            });
            return;
          }

          try {
            const evaluated = evaluator({
              leadId: item.leadId,
              email: item.originalEmail || item.lead.email || "",
              companyDomain:
                item.originalCompanyDomain ??
                item.companyIdentity.originalDomain ??
                item.companyIdentity.normalizedDomain ??
                item.lead.companyDomain,
              fullName: item.lead.fullName,
              firstName: item.lead.firstName,
              lastName: item.lead.lastName,
              companyName:
                item.originalCompanyName ??
                item.companyIdentity.originalName ??
                item.lead.companyName,
            });

            const committed = await db.$transaction(async (tx) => {
              const checkNow = new Date();
              const renewed = await tx.postFitValidationJob.updateMany({
                where: { id: job.id, activeLockId: lockId },
                data: {
                  lockExpiresAt: new Date(
                    checkNow.getTime() + POST_FIT_VALIDATION_CONFIG.lockLeaseMs
                  ),
                },
              });

              const postCheck = await tx.postFitValidationJob.findUnique({
                where: { id: job.id },
                select: { activeLockId: true },
              });

              if (renewed.count !== 1 || postCheck?.activeLockId !== lockId) {
                return false;
              }

              const updatedItem = await tx.postFitValidation.updateMany({
                where: { id: { in: [item.id] }, status: "PROCESSING" },
                data: {
                  status: "COMPLETED",
                  originalEmail: evaluated.originalEmail,
                  emailDomain: evaluated.emailDomain,
                  originalCompanyDomain: evaluated.originalCompanyDomain,
                  normalizedCompanyDomain: evaluated.normalizedCompanyDomain,
                  personalEmailResult: evaluated.personalEmailResult,
                  domainMatchResult: evaluated.domainMatchResult,
                  domainMatchExplanation: evaluated.domainMatchExplanation,
                  originalPersonName: evaluated.originalPersonName,
                  cleanedPersonName: evaluated.cleanedPersonName,
                  personNameCleanNotes: evaluated.personNameCleanNotes,
                  originalCompanyName: evaluated.originalCompanyName,
                  cleanedCompanyName: evaluated.cleanedCompanyName,
                  companyNameCleanNotes: evaluated.companyNameCleanNotes,
                  overallStatus: evaluated.overallStatus,
                  rejectionReason: evaluated.rejectionReason,
                  checkDetails: evaluated.checkDetails as unknown as Prisma.InputJsonValue,
                  errorCode: null,
                  errorMessage: null,
                  validatedAt: checkNow,
                },
              });

              return updatedItem.count === 1;
            });

            if (!committed) {
              leaseLost = true;
            }
          } catch (err: unknown) {
            const errorCode =
              typeof err === "object" && err !== null && "code" in err
                ? String((err as { code?: unknown }).code)
                : "VALIDATION_PROCESSING_ERROR";
            const errorMessage =
              err instanceof Error ? err.message : "Post-fit validation failed unexpectedly.";

            const committed = await db.$transaction(async (tx) => {
              const checkNow = new Date();
              const renewed = await tx.postFitValidationJob.updateMany({
                where: { id: job.id, activeLockId: lockId },
                data: {
                  lockExpiresAt: new Date(
                    checkNow.getTime() + POST_FIT_VALIDATION_CONFIG.lockLeaseMs
                  ),
                },
              });

              if (renewed.count !== 1) {
                return false;
              }

              const updatedItem = await tx.postFitValidation.updateMany({
                where: { id: { in: [item.id] }, status: "PROCESSING" },
                data: {
                  status: "FAILED",
                  errorCode,
                  errorMessage,
                  retryCount: item.retryCount + 1,
                  validatedAt: checkNow,
                },
              });

              return updatedItem.count === 1;
            });

            if (!committed) {
              leaseLost = true;
            }
          }
        }
      );
    }

    if (leaseLost) {
      throw new QualificationJobConflictError(
        "Worker lease was lost before post-fit validation batch could commit; stale writes prevented."
      );
    }

    const committedChunk = await db.$transaction(async (tx) => {
      const [latestJobState, allOrderedItems] = await Promise.all([
        tx.postFitValidationJob.findUnique({
          where: { id: job.id },
          select: {
            activeLockId: true,
            cancelRequested: true,
            pauseRequested: true,
            currentBatch: true,
          },
        }),
        tx.postFitValidation.findMany({
          where: { jobId: job.id },
          orderBy: { sequenceNumber: "asc" },
          select: {
            sequenceNumber: true,
            status: true,
            overallStatus: true,
            rejectionReason: true,
          },
        }),
      ]);

      if (!latestJobState || latestJobState.activeLockId !== lockId) {
        return false;
      }

      let passedCount = 0;
      let rejectedPersonalEmailCount = 0;
      let rejectedDomainMismatchCount = 0;
      let unverifiableCount = 0;
      let failedCount = 0;
      let pendingRemaining = 0;

      for (const row of allOrderedItems) {
        if (row.status === "COMPLETED") {
          if (row.overallStatus === "PASSED") passedCount += 1;
          else if (row.overallStatus === "UNVERIFIABLE") unverifiableCount += 1;
          else if (row.rejectionReason === "PERSONAL_EMAIL") rejectedPersonalEmailCount += 1;
          else rejectedDomainMismatchCount += 1;
        } else if (row.status === "FAILED") {
          failedCount += 1;
        } else {
          pendingRemaining += 1;
        }
      }

      let contiguousCheckpoint = 0;
      for (const row of allOrderedItems) {
        if (
          (row.status === "COMPLETED" || row.status === "FAILED") &&
          row.sequenceNumber === contiguousCheckpoint + 1
        ) {
          contiguousCheckpoint = row.sequenceNumber;
        } else {
          break;
        }
      }

      const processedLeads =
        passedCount +
        rejectedPersonalEmailCount +
        rejectedDomainMismatchCount +
        unverifiableCount +
        failedCount;
      const cancelRequested = Boolean(latestJobState.cancelRequested);
      const pauseRequested = Boolean(latestJobState.pauseRequested);
      const nextBatch = latestJobState.currentBatch + (pendingItems.length > 0 ? 1 : 0);

      let nextStatus: PostFitValidationJobStatus = "RUNNING";
      let nextPauseRequested = pauseRequested;
      let completedAt: Date | null = null;
      let errorSummary: string | null = null;

      if (cancelRequested) {
        nextStatus = "CANCELLED";
        nextPauseRequested = false;
      } else if (pauseRequested && pendingRemaining > 0) {
        nextStatus = "PAUSED";
        errorSummary = "Paused manually. Resume to continue from the last completed checkpoint.";
      } else if (pendingRemaining === 0) {
        nextStatus = failedCount > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED";
        nextPauseRequested = false;
        completedAt = new Date();
      }

      const updated = await tx.postFitValidationJob.updateMany({
        where: { id: job.id, activeLockId: lockId },
        data: {
          status: nextStatus,
          pauseRequested: nextPauseRequested,
          processedLeads,
          passedCount,
          rejectedPersonalEmailCount,
          rejectedDomainMismatchCount,
          unverifiableCount,
          failedCount,
          currentBatch: nextBatch,
          lastCompletedCheckpoint: contiguousCheckpoint,
          errorSummary,
          completedAt,
        },
      });

      return updated.count === 1;
    });

    if (!committedChunk) {
      throw new QualificationJobConflictError(
        "Worker lease expired before post-fit validation checkpoint could commit."
      );
    }

    return getPostFitValidationStatus(params.campaignId, params.workspaceId, job.id);
  } finally {
    await db.postFitValidationJob.updateMany({
      where: { id: job.id, activeLockId: lockId },
      data: { activeLockId: null, lockExpiresAt: null },
    });
  }
}

export async function pausePostFitValidationJob(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<PostFitValidationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.postFitValidationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No post-fit validation job found to pause.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED" ||
    job.status === "FAILED"
  ) {
    throw new QualificationJobConflictError(
      "Completed or cancelled post-fit validation jobs cannot be paused."
    );
  }

  if (job.status === "PAUSED" && job.pauseRequested) {
    return getPostFitValidationStatus(campaignId, workspaceId, job.id);
  }

  const now = new Date();
  const immediatePause = await db.postFitValidationJob.updateMany({
    where: {
      id: job.id,
      status: { in: ["PENDING", "RUNNING", "PAUSED"] },
      OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
    },
    data: {
      status: "PAUSED",
      pauseRequested: true,
      activeLockId: null,
      lockExpiresAt: null,
      errorSummary: "Paused manually. Resume to continue from the last completed checkpoint.",
    },
  });

  if (immediatePause.count === 0) {
    await db.postFitValidationJob.updateMany({
      where: { id: job.id, status: { in: ["PENDING", "RUNNING"] } },
      data: { pauseRequested: true },
    });
  }

  return getPostFitValidationStatus(campaignId, workspaceId, job.id);
}

export async function resumePostFitValidationJob(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<PostFitValidationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.postFitValidationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No post-fit validation job found to resume.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED" ||
    job.status === "FAILED" ||
    job.cancelRequested
  ) {
    throw new QualificationJobConflictError(
      "Cancelled, failed, or already completed post-fit validation jobs cannot be resumed."
    );
  }

  const now = new Date();
  const resumed = await db.$transaction(async (tx) => {
    const updated = await tx.postFitValidationJob.updateMany({
      where: {
        id: job.id,
        status: { in: ["PAUSED", "PENDING", "RUNNING"] },
        cancelRequested: false,
        OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
      },
      data: {
        status: "PENDING",
        pauseRequested: false,
        activeLockId: null,
        lockExpiresAt: null,
        errorSummary: null,
      },
    });

    if (updated.count !== 1) return false;

    await tx.postFitValidation.updateMany({
      where: { jobId: job.id, status: "PROCESSING" },
      data: { status: "PENDING" },
    });

    return true;
  });

  if (!resumed) {
    throw new QualificationJobConflictError(
      "Cannot resume while an active post-fit validation chunk is still running."
    );
  }

  return getPostFitValidationStatus(campaignId, workspaceId, job.id);
}

export async function retryFailedPostFitValidations(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<PostFitValidationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.postFitValidationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No post-fit validation job found to retry.");
  }

  if (job.status === "CANCELLED" || job.cancelRequested) {
    throw new QualificationJobConflictError(
      "Cancelled post-fit validation jobs cannot be retried."
    );
  }

  const now = new Date();
  if (job.activeLockId && job.lockExpiresAt && job.lockExpiresAt > now) {
    throw new QualificationJobConflictError(
      "Cannot retry while an active post-fit validation chunk is currently running."
    );
  }

  await db.$transaction(async (tx) => {
    const lockFree = await tx.postFitValidationJob.updateMany({
      where: {
        id: job.id,
        cancelRequested: false,
        OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
      },
      data: { activeLockId: null, lockExpiresAt: null },
    });

    if (lockFree.count !== 1) {
      throw new QualificationJobConflictError(
        "Cannot retry while an active post-fit validation chunk is currently running."
      );
    }

    const failedCount = await tx.postFitValidation.count({
      where: { jobId: job.id, status: "FAILED" },
    });

    if (failedCount === 0) {
      throw new QualificationJobConflictError(
        "There are no failed post-fit validation records to retry."
      );
    }

    await tx.postFitValidation.updateMany({
      where: { jobId: job.id, status: "FAILED" },
      data: { status: "PENDING", errorCode: null, errorMessage: null },
    });

    await tx.postFitValidation.updateMany({
      where: { jobId: job.id, status: "PROCESSING" },
      data: { status: "PENDING" },
    });

    const [passedCount, personalCount, mismatchCount, unverifiableCount] = await Promise.all([
      tx.postFitValidation.count({
        where: { jobId: job.id, status: "COMPLETED", overallStatus: "PASSED" },
      }),
      tx.postFitValidation.count({
        where: {
          jobId: job.id,
          status: "COMPLETED",
          overallStatus: "REJECTED",
          rejectionReason: "PERSONAL_EMAIL",
        },
      }),
      tx.postFitValidation.count({
        where: {
          jobId: job.id,
          status: "COMPLETED",
          overallStatus: "REJECTED",
          rejectionReason: { not: "PERSONAL_EMAIL" },
        },
      }),
      tx.postFitValidation.count({
        where: { jobId: job.id, status: "COMPLETED", overallStatus: "UNVERIFIABLE" },
      }),
    ]);

    await tx.postFitValidationJob.update({
      where: { id: job.id },
      data: {
        status: "PENDING",
        processedLeads: passedCount + personalCount + mismatchCount + unverifiableCount,
        passedCount,
        rejectedPersonalEmailCount: personalCount,
        rejectedDomainMismatchCount: mismatchCount,
        unverifiableCount,
        failedCount: 0,
        pauseRequested: false,
        cancelRequested: false,
        errorSummary: null,
        completedAt: null,
      },
    });
  });

  return getPostFitValidationStatus(campaignId, workspaceId, job.id);
}

export async function cancelPostFitValidationJob(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<PostFitValidationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.postFitValidationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No post-fit validation job found to cancel.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED"
  ) {
    throw new QualificationJobConflictError(
      "Completed or already cancelled post-fit validation jobs cannot be cancelled."
    );
  }

  const now = new Date();
  const immediateCancel = await db.postFitValidationJob.updateMany({
    where: {
      id: job.id,
      OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
    },
    data: {
      cancelRequested: true,
      pauseRequested: false,
      status: "CANCELLED",
      activeLockId: null,
      lockExpiresAt: null,
      errorSummary: null,
    },
  });

  if (immediateCancel.count === 0) {
    await db.postFitValidationJob.update({
      where: { id: job.id },
      data: { cancelRequested: true, pauseRequested: false },
    });
  }

  return getPostFitValidationStatus(campaignId, workspaceId, job.id);
}

export async function listPostFitValidationResults(params: {
  campaignId: string;
  workspaceId: string;
  jobId?: string;
  filter: "ALL" | "PASSED" | "PERSONAL_EMAIL" | "DOMAIN_MISMATCH" | "UNVERIFIABLE" | "FAILED";
  search?: string;
  page: number;
  pageSize: number;
}) {
  await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const targetJob = await db.postFitValidationJob.findFirst({
    where: {
      campaignId: params.campaignId,
      ...(params.jobId ? { id: params.jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  if (params.jobId && !targetJob) {
    throw new QualificationNotFoundError("Post-fit validation job not found for this campaign.");
  }

  if (!targetJob) {
    return {
      items: [] as PostFitValidationResultSummary[],
      pagination: {
        page: params.page,
        pageSize: params.pageSize,
        total: 0,
        totalPages: 1,
      },
    };
  }

  const filterWhere: Prisma.PostFitValidationWhereInput =
    params.filter === "FAILED"
      ? { status: "FAILED" }
      : params.filter === "PASSED"
        ? { status: "COMPLETED", overallStatus: "PASSED" }
        : params.filter === "UNVERIFIABLE"
          ? { status: "COMPLETED", overallStatus: "UNVERIFIABLE" }
          : params.filter === "PERSONAL_EMAIL"
            ? { status: "COMPLETED", overallStatus: "REJECTED", rejectionReason: "PERSONAL_EMAIL" }
            : params.filter === "DOMAIN_MISMATCH"
              ? {
                  status: "COMPLETED",
                  overallStatus: "REJECTED",
                  rejectionReason: { not: "PERSONAL_EMAIL" },
                }
              : {};

  const where: Prisma.PostFitValidationWhereInput = {
    jobId: targetJob.id,
    campaignId: params.campaignId,
    ...filterWhere,
    ...(params.search
      ? {
          OR: [
            { originalEmail: { contains: params.search, mode: "insensitive" } },
            { emailDomain: { contains: params.search, mode: "insensitive" } },
            { originalPersonName: { contains: params.search, mode: "insensitive" } },
            { cleanedPersonName: { contains: params.search, mode: "insensitive" } },
            { originalCompanyName: { contains: params.search, mode: "insensitive" } },
            { cleanedCompanyName: { contains: params.search, mode: "insensitive" } },
            { normalizedCompanyDomain: { contains: params.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    db.postFitValidation.count({ where }),
    db.postFitValidation.findMany({
      where,
      orderBy: [{ sequenceNumber: "asc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
  ]);

  const items: PostFitValidationResultSummary[] = rows.map((row) => ({
    id: row.id,
    jobId: row.jobId,
    leadId: row.leadId,
    companyIdentityId: row.companyIdentityId,
    companyQualificationId: row.companyQualificationId,
    titleQualificationId: row.titleQualificationId,
    sequenceNumber: row.sequenceNumber,
    status: row.status,
    originalEmail: row.originalEmail,
    emailDomain: row.emailDomain,
    originalCompanyDomain: row.originalCompanyDomain,
    normalizedCompanyDomain: row.normalizedCompanyDomain,
    personalEmailResult: row.personalEmailResult,
    domainMatchResult: row.domainMatchResult,
    domainMatchExplanation: row.domainMatchExplanation,
    originalPersonName: row.originalPersonName,
    cleanedPersonName: row.cleanedPersonName,
    personNameCleanNotes: row.personNameCleanNotes,
    originalCompanyName: row.originalCompanyName,
    cleanedCompanyName: row.cleanedCompanyName,
    companyNameCleanNotes: row.companyNameCleanNotes,
    overallStatus: row.overallStatus,
    rejectionReason: row.rejectionReason,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    retryCount: row.retryCount,
    validatedAt: row.validatedAt?.toISOString() ?? null,
  }));

  return {
    items,
    pagination: {
      page: params.page,
      pageSize: params.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
    },
  };
}

export async function getPostFitValidationResultDetail(
  campaignId: string,
  workspaceId: string,
  resultId: string
): Promise<PostFitValidationResultDetail> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const row = await db.postFitValidation.findFirst({
    where: { id: resultId, campaignId },
    include: {
      companyQualification: {
        select: {
          id: true,
          fitStatus: true,
          score: true,
          verdict: true,
        },
      },
      titleQualification: {
        select: {
          id: true,
          classification: true,
          originalJobTitle: true,
          evaluatedTitle: true,
          matchedDecisionMakerCategory: true,
        },
      },
    },
  });

  if (!row) {
    throw new QualificationNotFoundError("Post-fit validation result not found.");
  }

  return {
    id: row.id,
    jobId: row.jobId,
    leadId: row.leadId,
    companyIdentityId: row.companyIdentityId,
    companyQualificationId: row.companyQualificationId,
    titleQualificationId: row.titleQualificationId,
    sequenceNumber: row.sequenceNumber,
    status: row.status,
    originalEmail: row.originalEmail,
    emailDomain: row.emailDomain,
    originalCompanyDomain: row.originalCompanyDomain,
    normalizedCompanyDomain: row.normalizedCompanyDomain,
    personalEmailResult: row.personalEmailResult,
    domainMatchResult: row.domainMatchResult,
    domainMatchExplanation: row.domainMatchExplanation,
    originalPersonName: row.originalPersonName,
    cleanedPersonName: row.cleanedPersonName,
    personNameCleanNotes: row.personNameCleanNotes,
    originalCompanyName: row.originalCompanyName,
    cleanedCompanyName: row.cleanedCompanyName,
    companyNameCleanNotes: row.companyNameCleanNotes,
    overallStatus: row.overallStatus,
    rejectionReason: row.rejectionReason,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    retryCount: row.retryCount,
    validatedAt: row.validatedAt?.toISOString() ?? null,
    checkDetails: row.checkDetails,
    companyQualification: {
      id: row.companyQualification.id,
      fitStatus: row.companyQualification.fitStatus,
      score: row.companyQualification.score,
      verdict: row.companyQualification.verdict,
    },
    titleQualification: {
      id: row.titleQualification.id,
      classification: row.titleQualification.classification,
      originalJobTitle: row.titleQualification.originalJobTitle,
      evaluatedTitle: row.titleQualification.evaluatedTitle,
      matchedDecisionMakerCategory: row.titleQualification.matchedDecisionMakerCategory,
    },
  };
}
