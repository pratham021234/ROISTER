import crypto from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma/client";
import { TITLE_QUALIFICATION_CONFIG } from "@/lib/config";
import { getDb } from "@/lib/db";
import type { GeminiTransport } from "@/lib/ai/gemini-client";
import { icpProfileSchema, type IcpProfile } from "@/lib/ai/schemas/icp-schema";
import { evaluateSingleTitleFit } from "@/lib/ai/services/title-qualifier";
import { requireCampaignForWorkspace } from "@/features/campaigns/server/campaign-service";
import {
  QualificationJobConflictError,
  QualificationNotFoundError,
  QualificationPrerequisiteError,
} from "@/features/qualification/server/company-qualification-service";
import {
  buildTitleEvaluationContextKey,
  cleanJobTitle,
  extractDepartmentFromOriginalData,
} from "@/services/title/title-normalization";
import type {
  CompanyFitStatus,
  TitleFitClassification,
  TitleQualificationItemStatus,
  TitleQualificationJobStatus,
} from "@/types";

export interface TitleQualificationStatusData {
  campaignId: string;
  campaignName: string;
  prerequisites: {
    icpApproved: boolean;
    companyFitCompleted: boolean;
    companyQualificationJobId: string | null;
    eligibleCompaniesCount: number;
    titlePromptApproved: boolean;
    approvedPromptVersionId: string | null;
    approvedPromptVersionNumber: number | null;
    approvedPromptName: string | null;
    hasEligibleLeads: boolean;
    eligibleLeadsCount: number;
    excludedByCompanyFitCount: number;
    excludedMissingTitleCount: number;
  };
  job: {
    id: string;
    companyQualificationJobId: string;
    status: TitleQualificationJobStatus;
    totalEligibleLeads: number;
    processedLeads: number;
    fitCount: number;
    noFitCount: number;
    failedCount: number;
    batchSize: number;
    currentBatch: number;
    lastCompletedCheckpoint: number;
    promptVersionId: string;
    promptVersionNumber: number;
    promptName: string;
    pauseRequested: boolean;
    cancelRequested: boolean;
    errorSummary: string | null;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
    breakdown: {
      FIT: number;
      NO_FIT: number;
      FAILED: number;
      PENDING: number;
    };
  } | null;
}

export interface TitleQualificationResultSummary {
  id: string;
  jobId: string;
  leadId: string;
  companyIdentityId: string;
  companyQualificationId: string;
  sequenceNumber: number;
  status: TitleQualificationItemStatus;
  originalJobTitle: string;
  evaluatedTitle: string;
  classification: TitleFitClassification | null;
  matchedDecisionMakerCategory: string | null;
  reasoningSummary: string | null;
  reusedFromId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  evaluatedAt: string | null;
  promptVersionId: string;
  promptVersionNumber: number;
  contact: {
    fullName: string | null;
    firstName: string | null;
    lastName: string | null;
    department: string | null;
  };
  company: {
    originalName: string | null;
    normalizedDomain: string | null;
    industry: string | null;
    fitStatus: CompanyFitStatus | null;
    score: number | null;
  };
}

export interface TitleQualificationResultDetail extends TitleQualificationResultSummary {
  supportingEvidence: unknown[];
  uncertaintyNotes: string | null;
  model: string | null;
  promptName: string;
  companyVerdict: string | null;
  companyReasoningSummary: string | null;
}

interface EligibleTitleLeadRecord {
  leadId: string;
  companyIdentityId: string;
  companyQualificationId: string;
  originalJobTitle: string;
  evaluatedTitle: string;
  evaluationContextKey: string;
}

function parseSnapshotPayload(
  snapshot: unknown,
  fallbackCampaignName: string,
  fallbackCampaignDescription: string | null
): {
  profile: IcpProfile;
  campaignSegment: { campaignName: string; campaignDescription: string | null };
} {
  if (
    typeof snapshot === "object" &&
    snapshot !== null &&
    "profile" in snapshot &&
    "campaignSegment" in snapshot
  ) {
    const typed = snapshot as {
      profile: unknown;
      campaignSegment: { campaignName?: string; campaignDescription?: string | null };
    };
    return {
      profile: icpProfileSchema.parse(typed.profile),
      campaignSegment: {
        campaignName: typed.campaignSegment?.campaignName ?? fallbackCampaignName,
        campaignDescription:
          typed.campaignSegment?.campaignDescription ?? fallbackCampaignDescription,
      },
    };
  }

  return {
    profile: icpProfileSchema.parse(snapshot),
    campaignSegment: {
      campaignName: fallbackCampaignName,
      campaignDescription: fallbackCampaignDescription,
    },
  };
}

async function computeEligibilityAndPrerequisites(campaignId: string) {
  const db = getDb();

  const [analysis, titlePrompt, completedCompanyJob] = await Promise.all([
    db.icpAnalysis.findUnique({
      where: { campaignId },
      select: { id: true, status: true, approvedProfile: true },
    }),
    db.evaluationPrompt.findFirst({
      where: { campaignId, promptType: "TITLE_FIT" },
      include: {
        versions: {
          where: { status: "APPROVED" },
          orderBy: { version: "desc" },
          take: 1,
        },
      },
    }),
    db.companyQualificationJob.findFirst({
      where: {
        campaignId,
        status: { in: ["COMPLETED", "COMPLETED_WITH_ERRORS"] },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        importJobId: true,
      },
    }),
  ]);

  const approvedPromptVersion = titlePrompt?.versions[0] ?? null;
  const icpApproved = Boolean(analysis?.status === "APPROVED" && analysis.approvedProfile);

  let eligibleCompaniesCount = 0;
  let excludedByCompanyFitCount = 0;
  let excludedMissingTitleCount = 0;
  const eligibleLeads: EligibleTitleLeadRecord[] = [];

  if (completedCompanyJob) {
    const [eligibleCompanyQuals, validLeads] = await Promise.all([
      db.companyQualification.findMany({
        where: {
          jobId: completedCompanyJob.id,
          campaignId,
          status: "COMPLETED",
          fitStatus: { in: ["STRONG_FIT", "POTENTIAL_FIT"] },
        },
        select: {
          id: true,
          companyIdentityId: true,
          companyIdentity: {
            select: {
              industry: true,
            },
          },
        },
      }),
      db.lead.findMany({
        where: {
          campaignId,
          importJobId: completedCompanyJob.importJobId,
          preprocessingStatus: "VALID",
        },
        orderBy: { sourceRowNumber: "asc" },
        select: {
          id: true,
          companyIdentityId: true,
          jobTitle: true,
          originalData: true,
        },
      }),
    ]);

    eligibleCompaniesCount = eligibleCompanyQuals.length;
    const companyQualByIdentityId = new Map(
      eligibleCompanyQuals.map((q) => [q.companyIdentityId, q])
    );

    for (const lead of validLeads) {
      if (!lead.companyIdentityId) {
        excludedByCompanyFitCount += 1;
        continue;
      }

      const companyQual = companyQualByIdentityId.get(lead.companyIdentityId);
      if (!companyQual) {
        excludedByCompanyFitCount += 1;
        continue;
      }

      const cleaned = cleanJobTitle(lead.jobTitle);
      if (!cleaned.usable) {
        excludedMissingTitleCount += 1;
        continue;
      }

      const department = extractDepartmentFromOriginalData(
        (lead.originalData as Record<string, unknown> | null) ?? null
      );

      eligibleLeads.push({
        leadId: lead.id,
        companyIdentityId: lead.companyIdentityId,
        companyQualificationId: companyQual.id,
        originalJobTitle: cleaned.originalTitle,
        evaluatedTitle: cleaned.evaluatedTitle,
        evaluationContextKey: buildTitleEvaluationContextKey({
          normalizedTitleKey: cleaned.normalizedTitleKey,
          department,
          companyIndustry: companyQual.companyIdentity.industry,
        }),
      });
    }
  }

  return {
    analysis,
    approvedPromptVersion,
    icpApproved,
    completedCompanyJob,
    eligibleCompaniesCount,
    eligibleLeads,
    excludedByCompanyFitCount,
    excludedMissingTitleCount,
  };
}

export async function getTitleQualificationStatus(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<TitleQualificationStatusData> {
  const campaign = await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const [prereqData, job] = await Promise.all([
    computeEligibilityAndPrerequisites(campaignId),
    db.titleQualificationJob.findFirst({
      where: {
        campaignId,
        ...(jobId ? { id: jobId } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        promptVersion: {
          select: { id: true, version: true, name: true },
        },
      },
    }),
  ]);

  if (jobId && !job) {
    throw new QualificationNotFoundError("Title qualification job not found for this campaign.");
  }

  let jobSummary: TitleQualificationStatusData["job"] = null;
  if (job) {
    const grouped = await db.titleQualification.groupBy({
      by: ["status", "classification"],
      where: { jobId: job.id },
      _count: { _all: true },
    });

    const breakdown = {
      FIT: 0,
      NO_FIT: 0,
      FAILED: 0,
      PENDING: 0,
    };

    for (const row of grouped) {
      if (row.status === "FAILED") {
        breakdown.FAILED += row._count._all;
      } else if (row.status === "PENDING" || row.status === "PROCESSING") {
        breakdown.PENDING += row._count._all;
      } else if (row.classification === "FIT") {
        breakdown.FIT += row._count._all;
      } else if (row.classification === "NO_FIT") {
        breakdown.NO_FIT += row._count._all;
      }
    }

    jobSummary = {
      id: job.id,
      companyQualificationJobId: job.companyQualificationJobId,
      status: job.status,
      totalEligibleLeads: job.totalEligibleLeads,
      processedLeads: job.processedLeads,
      fitCount: job.fitCount,
      noFitCount: job.noFitCount,
      failedCount: job.failedCount,
      batchSize: job.batchSize,
      currentBatch: job.currentBatch,
      lastCompletedCheckpoint: job.lastCompletedCheckpoint,
      promptVersionId: job.promptVersionId,
      promptVersionNumber: job.promptVersion.version,
      promptName: job.promptVersion.name,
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
      icpApproved: prereqData.icpApproved,
      companyFitCompleted: Boolean(prereqData.completedCompanyJob),
      companyQualificationJobId: prereqData.completedCompanyJob?.id ?? null,
      eligibleCompaniesCount: prereqData.eligibleCompaniesCount,
      titlePromptApproved: Boolean(prereqData.approvedPromptVersion),
      approvedPromptVersionId: prereqData.approvedPromptVersion?.id ?? null,
      approvedPromptVersionNumber: prereqData.approvedPromptVersion?.version ?? null,
      approvedPromptName: prereqData.approvedPromptVersion?.name ?? null,
      hasEligibleLeads: prereqData.eligibleLeads.length > 0,
      eligibleLeadsCount: prereqData.eligibleLeads.length,
      excludedByCompanyFitCount: prereqData.excludedByCompanyFitCount,
      excludedMissingTitleCount: prereqData.excludedMissingTitleCount,
    },
    job: jobSummary,
  };
}

export async function startTitleQualificationJob(
  campaignId: string,
  workspaceId: string,
  options?: { batchSize?: number }
): Promise<TitleQualificationStatusData> {
  const campaign = await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const existingActive = await db.titleQualificationJob.findFirst({
    where: {
      campaignId,
      status: { in: ["PENDING", "RUNNING", "PAUSED"] },
    },
    select: { id: true, status: true },
  });

  if (existingActive) {
    throw new QualificationJobConflictError(
      existingActive.status === "PAUSED"
        ? "A paused title qualification job already exists for this campaign. Resume or cancel it before starting a new run."
        : "A title qualification job is already pending or running for this campaign."
    );
  }

  const prereq = await computeEligibilityAndPrerequisites(campaignId);

  if (!prereq.icpApproved || !prereq.analysis?.approvedProfile) {
    throw new QualificationPrerequisiteError(
      "Approve the campaign's ICP Intelligence profile before starting title qualification."
    );
  }

  const approvedIcp = icpProfileSchema.parse(prereq.analysis.approvedProfile);

  if (!prereq.completedCompanyJob) {
    throw new QualificationPrerequisiteError(
      "Complete Company Fit qualification before starting Title Fit qualification."
    );
  }

  if (!prereq.approvedPromptVersion) {
    throw new QualificationPrerequisiteError(
      "Approve a Title Fit Prompt version in Prompt Studio before starting qualification."
    );
  }

  if (prereq.eligibleLeads.length === 0) {
    throw new QualificationPrerequisiteError(
      "No eligible leads with STRONG_FIT/POTENTIAL_FIT companies and usable job titles were found."
    );
  }

  const batchSize = options?.batchSize ?? TITLE_QUALIFICATION_CONFIG.batchSize;
  const companyQualJobId = prereq.completedCompanyJob.id;
  const promptVersionId = prereq.approvedPromptVersion.id;
  const icpAnalysisId = prereq.analysis.id;

  const icpSnapshot = {
    profile: approvedIcp,
    campaignSegment: {
      campaignName: campaign.name,
      campaignDescription: campaign.description ?? null,
    },
  };

  const createdJob = await db.$transaction(async (tx) => {
    const job = await tx.titleQualificationJob.create({
      data: {
        campaignId,
        companyQualificationJobId: companyQualJobId,
        promptVersionId,
        icpAnalysisId,
        icpSnapshot: icpSnapshot as unknown as Prisma.InputJsonValue,
        status: "PENDING",
        totalEligibleLeads: prereq.eligibleLeads.length,
        batchSize,
        pauseRequested: false,
        cancelRequested: false,
      },
    });

    await tx.titleQualification.createMany({
      data: prereq.eligibleLeads.map((lead, index) => ({
        campaignId,
        jobId: job.id,
        leadId: lead.leadId,
        companyIdentityId: lead.companyIdentityId,
        companyQualificationId: lead.companyQualificationId,
        promptVersionId,
        sequenceNumber: index + 1,
        status: "PENDING",
        originalJobTitle: lead.originalJobTitle,
        evaluatedTitle: lead.evaluatedTitle,
        evaluationContextKey: lead.evaluationContextKey,
      })),
    });

    return job;
  });

  return getTitleQualificationStatus(campaignId, workspaceId, createdJob.id);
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

interface EvaluatedTitlePayload {
  sourceItemId: string;
  classification: TitleFitClassification;
  matchedDecisionMakerCategory: string | null;
  reasoningSummary: string;
  supportingEvidence: unknown;
  uncertaintyNotes: string;
  rawText: string;
  model: string;
}

export async function processTitleQualificationChunk(params: {
  campaignId: string;
  workspaceId: string;
  jobId?: string;
  batchSize?: number;
  transport?: GeminiTransport;
}): Promise<TitleQualificationStatusData> {
  const campaign = await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const job = await db.titleQualificationJob.findFirst({
    where: {
      campaignId: params.campaignId,
      ...(params.jobId ? { id: params.jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      promptVersion: true,
    },
  });

  if (!job) {
    throw new QualificationNotFoundError("No title qualification job found for this campaign.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED" ||
    job.status === "FAILED"
  ) {
    return getTitleQualificationStatus(params.campaignId, params.workspaceId, job.id);
  }

  const now = new Date();
  const hasLiveLock = Boolean(job.activeLockId && job.lockExpiresAt && job.lockExpiresAt > now);

  if (job.cancelRequested) {
    if (!hasLiveLock) {
      await db.titleQualificationJob.updateMany({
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
    return getTitleQualificationStatus(params.campaignId, params.workspaceId, job.id);
  }

  if (job.status === "PAUSED" || job.pauseRequested) {
    if (job.status !== "PAUSED" && !hasLiveLock) {
      await db.titleQualificationJob.updateMany({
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
    return getTitleQualificationStatus(params.campaignId, params.workspaceId, job.id);
  }

  const lockId = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + TITLE_QUALIFICATION_CONFIG.lockLeaseMs);

  const lockResult = await db.titleQualificationJob.updateMany({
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
    const refreshed = await db.titleQualificationJob.findUnique({ where: { id: job.id } });
    if (
      refreshed &&
      (refreshed.status === "PAUSED" ||
        refreshed.pauseRequested ||
        refreshed.cancelRequested ||
        refreshed.status === "CANCELLED" ||
        refreshed.status === "COMPLETED" ||
        refreshed.status === "COMPLETED_WITH_ERRORS")
    ) {
      return getTitleQualificationStatus(params.campaignId, params.workspaceId, job.id);
    }
    throw new QualificationJobConflictError(
      "Another title qualification chunk is currently processing for this job."
    );
  }

  let leaseLost = false;

  try {
    const snapshot = parseSnapshotPayload(
      job.icpSnapshot,
      campaign.name,
      campaign.description ?? null
    );
    const chunkSize = params.batchSize ?? job.batchSize;

    // Crash recovery: reset any orphaned PROCESSING items before taking next pending batch.
    await db.titleQualification.updateMany({
      where: { jobId: job.id, status: "PROCESSING" },
      data: { status: "PENDING" },
    });

    const pendingItems = await db.titleQualification.findMany({
      where: {
        jobId: job.id,
        status: "PENDING",
      },
      orderBy: { sequenceNumber: "asc" },
      take: chunkSize,
      include: {
        lead: {
          select: {
            fullName: true,
            firstName: true,
            lastName: true,
            originalData: true,
          },
        },
        companyIdentity: {
          select: {
            originalName: true,
            industry: true,
          },
        },
        companyQualification: {
          select: {
            fitStatus: true,
          },
        },
      },
    });

    let quotaExhausted = false;
    const inChunkEvaluations = new Map<string, Promise<EvaluatedTitlePayload>>();

    if (pendingItems.length > 0) {
      await db.titleQualification.updateMany({
        where: { id: { in: pendingItems.map((item) => item.id) }, status: "PENDING" },
        data: { status: "PROCESSING" },
      });

      await runWithConcurrency(
        pendingItems,
        TITLE_QUALIFICATION_CONFIG.concurrency,
        async (item) => {
          const liveState = await db.titleQualificationJob.findUnique({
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

          if (quotaExhausted || liveState.cancelRequested || liveState.pauseRequested) {
            await db.titleQualification.updateMany({
              where: { id: { in: [item.id] }, status: "PROCESSING" },
              data: { status: "PENDING" },
            });
            return;
          }

          try {
            // Re-verify usability defensively even after job creation
            const cleaned = cleanJobTitle(item.evaluatedTitle);
            if (!cleaned.usable) {
              throw Object.assign(
                new Error("Lead does not contain a usable job title for evaluation."),
                { code: "INVALID_TITLE" }
              );
            }

            // Safe reuse check 1: lookup already committed COMPLETED item with exact context in same job
            const existingReusable = await db.titleQualification.findFirst({
              where: {
                jobId: job.id,
                evaluationContextKey: item.evaluationContextKey,
                status: "COMPLETED",
              },
              orderBy: { sequenceNumber: "asc" },
              select: {
                id: true,
                classification: true,
                matchedDecisionMakerCategory: true,
                reasoningSummary: true,
                supportingEvidence: true,
                uncertaintyNotes: true,
                rawOutput: true,
                model: true,
              },
            });

            let resolved: EvaluatedTitlePayload;
            let reusedFromId: string | null = null;

            if (existingReusable && existingReusable.classification) {
              resolved = {
                sourceItemId: existingReusable.id,
                classification: existingReusable.classification,
                matchedDecisionMakerCategory: existingReusable.matchedDecisionMakerCategory,
                reasoningSummary:
                  existingReusable.reasoningSummary ??
                  "Classified from identical title and evaluation context in this campaign run.",
                supportingEvidence: existingReusable.supportingEvidence ?? [],
                uncertaintyNotes:
                  existingReusable.uncertaintyNotes ??
                  "Evaluated consistently with matching context.",
                rawText:
                  typeof existingReusable.rawOutput === "object" &&
                  existingReusable.rawOutput !== null &&
                  "rawText" in existingReusable.rawOutput
                    ? String((existingReusable.rawOutput as { rawText?: unknown }).rawText ?? "")
                    : "",
                model: existingReusable.model ?? "reused",
              };
              reusedFromId = existingReusable.id;
            } else {
              // Safe reuse check 2: coalesce identical concurrent title evaluations within current batch
              let pendingPromise = inChunkEvaluations.get(item.evaluationContextKey);
              if (!pendingPromise) {
                const contactName =
                  item.lead.fullName?.trim() ||
                  [item.lead.firstName, item.lead.lastName].filter(Boolean).join(" ").trim() ||
                  null;
                const department = extractDepartmentFromOriginalData(
                  (item.lead.originalData as Record<string, unknown> | null) ?? null
                );

                pendingPromise = evaluateSingleTitleFit({
                  lead: {
                    contactName,
                    jobTitle: cleaned.evaluatedTitle,
                    department,
                    companyName: item.companyIdentity.originalName,
                    companyIndustry: item.companyIdentity.industry,
                    companyFitStatus: item.companyQualification.fitStatus ?? "STRONG_FIT",
                  },
                  campaignSegment: snapshot.campaignSegment,
                  approvedIcp: snapshot.profile,
                  approvedPromptContent: job.promptVersion.content,
                  transport: params.transport,
                }).then((res) => ({
                  sourceItemId: item.id,
                  classification: res.output.classification,
                  matchedDecisionMakerCategory: res.output.matchedDecisionMakerCategory,
                  reasoningSummary: res.output.reasoningSummary,
                  supportingEvidence: res.output.supportingEvidence,
                  uncertaintyNotes: res.output.uncertaintyNotes,
                  rawText: res.rawText,
                  model: res.model,
                }));

                inChunkEvaluations.set(item.evaluationContextKey, pendingPromise);
              }

              resolved = await pendingPromise;
              if (resolved.sourceItemId !== item.id) {
                reusedFromId = resolved.sourceItemId;
              }
            }

            const committed = await db.$transaction(async (tx) => {
              const checkNow = new Date();
              const renewed = await tx.titleQualificationJob.updateMany({
                where: {
                  id: job.id,
                  activeLockId: lockId,
                },
                data: {
                  lockExpiresAt: new Date(
                    checkNow.getTime() + TITLE_QUALIFICATION_CONFIG.lockLeaseMs
                  ),
                },
              });

              const postCheck = await tx.titleQualificationJob.findUnique({
                where: { id: job.id },
                select: { activeLockId: true },
              });

              if (renewed.count !== 1 || postCheck?.activeLockId !== lockId) {
                return false;
              }

              const updatedItem = await tx.titleQualification.updateMany({
                where: { id: { in: [item.id] }, status: "PROCESSING" },
                data: {
                  status: "COMPLETED",
                  classification: resolved.classification,
                  matchedDecisionMakerCategory: resolved.matchedDecisionMakerCategory,
                  reasoningSummary: resolved.reasoningSummary,
                  supportingEvidence: resolved.supportingEvidence as Prisma.InputJsonValue,
                  uncertaintyNotes: resolved.uncertaintyNotes,
                  reusedFromId,
                  rawOutput: { rawText: resolved.rawText } as Prisma.InputJsonValue,
                  model: resolved.model,
                  errorCode: null,
                  errorMessage: null,
                  evaluatedAt: checkNow,
                },
              });

              return updatedItem.count === 1;
            });

            if (!committed) {
              leaseLost = true;
            }
          } catch (err: unknown) {
            inChunkEvaluations.delete(item.evaluationContextKey);

            const errorCode =
              typeof err === "object" && err !== null && "code" in err
                ? String((err as { code?: unknown }).code)
                : "AI_PROVIDER_ERROR";
            const errorMessage =
              err instanceof Error ? err.message : "Title evaluation failed unexpectedly.";

            if (errorCode === "AI_QUOTA_EXHAUSTED") {
              quotaExhausted = true;
            }

            const committed = await db.$transaction(async (tx) => {
              const checkNow = new Date();
              const renewed = await tx.titleQualificationJob.updateMany({
                where: {
                  id: job.id,
                  activeLockId: lockId,
                },
                data: {
                  lockExpiresAt: new Date(
                    checkNow.getTime() + TITLE_QUALIFICATION_CONFIG.lockLeaseMs
                  ),
                },
              });

              if (renewed.count !== 1) {
                return false;
              }

              const updatedItem = await tx.titleQualification.updateMany({
                where: { id: { in: [item.id] }, status: "PROCESSING" },
                data: {
                  status: "FAILED",
                  errorCode,
                  errorMessage,
                  retryCount: item.retryCount + 1,
                  evaluatedAt: checkNow,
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
        "Worker lease was lost before the title qualification batch completed; stale writes were prevented."
      );
    }

    const committedChunk = await db.$transaction(async (tx) => {
      const [latestJobState, allOrderedItems] = await Promise.all([
        tx.titleQualificationJob.findUnique({
          where: { id: job.id },
          select: {
            activeLockId: true,
            cancelRequested: true,
            pauseRequested: true,
            currentBatch: true,
          },
        }),
        tx.titleQualification.findMany({
          where: { jobId: job.id },
          orderBy: { sequenceNumber: "asc" },
          select: { sequenceNumber: true, status: true, classification: true },
        }),
      ]);

      if (!latestJobState || latestJobState.activeLockId !== lockId) {
        return false;
      }

      let fitCount = 0;
      let noFitCount = 0;
      let failedCount = 0;
      let pendingRemaining = 0;

      for (const row of allOrderedItems) {
        if (row.status === "COMPLETED") {
          if (row.classification === "FIT") fitCount += 1;
          else noFitCount += 1;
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

      const processedLeads = fitCount + noFitCount + failedCount;
      const cancelRequested = Boolean(latestJobState.cancelRequested);
      const pauseRequested = Boolean(latestJobState.pauseRequested);
      const nextBatch = latestJobState.currentBatch + (pendingItems.length > 0 ? 1 : 0);

      let nextStatus: TitleQualificationJobStatus = "RUNNING";
      let nextPauseRequested = pauseRequested;
      let completedAt: Date | null = null;
      let errorSummary: string | null = null;

      if (cancelRequested) {
        nextStatus = "CANCELLED";
        nextPauseRequested = false;
      } else if (quotaExhausted && pendingRemaining > 0) {
        nextStatus = "PAUSED";
        nextPauseRequested = true;
        errorSummary =
          "Paused automatically because Gemini API quota was exhausted. Retry or resume once quota is restored.";
      } else if (pauseRequested && pendingRemaining > 0) {
        nextStatus = "PAUSED";
        errorSummary = "Paused manually. Resume to continue from the last completed checkpoint.";
      } else if (pendingRemaining === 0) {
        nextStatus = failedCount > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED";
        nextPauseRequested = false;
        completedAt = new Date();
      }

      const updated = await tx.titleQualificationJob.updateMany({
        where: { id: job.id, activeLockId: lockId },
        data: {
          status: nextStatus,
          pauseRequested: nextPauseRequested,
          processedLeads,
          fitCount,
          noFitCount,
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
        "Worker lease expired before title qualification checkpoint could be committed."
      );
    }

    return getTitleQualificationStatus(params.campaignId, params.workspaceId, job.id);
  } finally {
    await db.titleQualificationJob.updateMany({
      where: { id: job.id, activeLockId: lockId },
      data: { activeLockId: null, lockExpiresAt: null },
    });
  }
}

export async function pauseTitleQualificationJob(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<TitleQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.titleQualificationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No title qualification job found to pause.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED" ||
    job.status === "FAILED"
  ) {
    throw new QualificationJobConflictError(
      "Completed or cancelled title qualification jobs cannot be paused."
    );
  }

  if (job.status === "PAUSED" && job.pauseRequested) {
    return getTitleQualificationStatus(campaignId, workspaceId, job.id);
  }

  const now = new Date();
  const immediatePause = await db.titleQualificationJob.updateMany({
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
    await db.titleQualificationJob.updateMany({
      where: {
        id: job.id,
        status: { in: ["PENDING", "RUNNING"] },
      },
      data: {
        pauseRequested: true,
      },
    });
  }

  return getTitleQualificationStatus(campaignId, workspaceId, job.id);
}

export async function resumeTitleQualificationJob(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<TitleQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.titleQualificationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No title qualification job found to resume.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED" ||
    job.status === "FAILED" ||
    job.cancelRequested
  ) {
    throw new QualificationJobConflictError(
      "Cancelled, failed, or already completed title qualification jobs cannot be resumed."
    );
  }

  const now = new Date();
  const resumed = await db.$transaction(async (tx) => {
    const updated = await tx.titleQualificationJob.updateMany({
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

    if (updated.count !== 1) {
      return false;
    }

    await tx.titleQualification.updateMany({
      where: { jobId: job.id, status: "PROCESSING" },
      data: { status: "PENDING" },
    });

    return true;
  });

  if (!resumed) {
    throw new QualificationJobConflictError(
      "Cannot resume while an active title qualification chunk is still running."
    );
  }

  return getTitleQualificationStatus(campaignId, workspaceId, job.id);
}

export async function retryFailedTitleQualifications(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<TitleQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.titleQualificationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No title qualification job found to retry.");
  }

  if (job.status === "CANCELLED" || job.cancelRequested) {
    throw new QualificationJobConflictError(
      "Cancelled title qualification jobs cannot be retried."
    );
  }

  const now = new Date();
  if (job.activeLockId && job.lockExpiresAt && job.lockExpiresAt > now) {
    throw new QualificationJobConflictError(
      "Cannot retry while an active title qualification chunk is currently running."
    );
  }

  await db.$transaction(async (tx) => {
    const lockFree = await tx.titleQualificationJob.updateMany({
      where: {
        id: job.id,
        cancelRequested: false,
        OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
      },
      data: {
        activeLockId: null,
        lockExpiresAt: null,
      },
    });

    if (lockFree.count !== 1) {
      throw new QualificationJobConflictError(
        "Cannot retry while an active title qualification chunk is currently running."
      );
    }

    const failedCount = await tx.titleQualification.count({
      where: { jobId: job.id, status: "FAILED" },
    });

    if (failedCount === 0) {
      throw new QualificationJobConflictError("There are no failed lead evaluations to retry.");
    }

    await tx.titleQualification.updateMany({
      where: { jobId: job.id, status: "FAILED" },
      data: {
        status: "PENDING",
        errorCode: null,
        errorMessage: null,
      },
    });

    await tx.titleQualification.updateMany({
      where: { jobId: job.id, status: "PROCESSING" },
      data: { status: "PENDING" },
    });

    const [fitCount, noFitCount] = await Promise.all([
      tx.titleQualification.count({
        where: { jobId: job.id, status: "COMPLETED", classification: "FIT" },
      }),
      tx.titleQualification.count({
        where: { jobId: job.id, status: "COMPLETED", classification: "NO_FIT" },
      }),
    ]);

    await tx.titleQualificationJob.update({
      where: { id: job.id },
      data: {
        status: "PENDING",
        processedLeads: fitCount + noFitCount,
        fitCount,
        noFitCount,
        failedCount: 0,
        pauseRequested: false,
        cancelRequested: false,
        errorSummary: null,
        completedAt: null,
      },
    });
  });

  return getTitleQualificationStatus(campaignId, workspaceId, job.id);
}

export async function cancelTitleQualificationJob(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<TitleQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.titleQualificationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No title qualification job found to cancel.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED"
  ) {
    throw new QualificationJobConflictError(
      "Completed or already cancelled title qualification jobs cannot be cancelled."
    );
  }

  const now = new Date();
  const immediateCancel = await db.titleQualificationJob.updateMany({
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
    await db.titleQualificationJob.update({
      where: { id: job.id },
      data: {
        cancelRequested: true,
        pauseRequested: false,
      },
    });
  }

  return getTitleQualificationStatus(campaignId, workspaceId, job.id);
}

export async function listTitleQualificationResults(params: {
  campaignId: string;
  workspaceId: string;
  jobId?: string;
  filter: "ALL" | "FIT" | "NO_FIT" | "FAILED";
  search?: string;
  page: number;
  pageSize: number;
}) {
  await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const targetJob = await db.titleQualificationJob.findFirst({
    where: {
      campaignId: params.campaignId,
      ...(params.jobId ? { id: params.jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  if (params.jobId && !targetJob) {
    throw new QualificationNotFoundError("Title qualification job not found for this campaign.");
  }

  if (!targetJob) {
    return {
      items: [] as TitleQualificationResultSummary[],
      pagination: {
        page: params.page,
        pageSize: params.pageSize,
        total: 0,
        totalPages: 1,
      },
    };
  }

  const where: Prisma.TitleQualificationWhereInput = {
    jobId: targetJob.id,
    campaignId: params.campaignId,
    ...(params.filter === "FAILED"
      ? { status: "FAILED" }
      : params.filter !== "ALL"
        ? { classification: params.filter }
        : {}),
    ...(params.search
      ? {
          OR: [
            { originalJobTitle: { contains: params.search, mode: "insensitive" } },
            { evaluatedTitle: { contains: params.search, mode: "insensitive" } },
            { matchedDecisionMakerCategory: { contains: params.search, mode: "insensitive" } },
            { lead: { fullName: { contains: params.search, mode: "insensitive" } } },
            { lead: { firstName: { contains: params.search, mode: "insensitive" } } },
            { lead: { lastName: { contains: params.search, mode: "insensitive" } } },
            { companyIdentity: { originalName: { contains: params.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    db.titleQualification.count({ where }),
    db.titleQualification.findMany({
      where,
      orderBy: [{ sequenceNumber: "asc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        lead: {
          select: {
            fullName: true,
            firstName: true,
            lastName: true,
            originalData: true,
          },
        },
        companyIdentity: {
          select: {
            originalName: true,
            normalizedDomain: true,
            industry: true,
          },
        },
        companyQualification: {
          select: {
            fitStatus: true,
            score: true,
          },
        },
        promptVersion: {
          select: { id: true, version: true },
        },
      },
    }),
  ]);

  const items: TitleQualificationResultSummary[] = rows.map((row) => ({
    id: row.id,
    jobId: row.jobId,
    leadId: row.leadId,
    companyIdentityId: row.companyIdentityId,
    companyQualificationId: row.companyQualificationId,
    sequenceNumber: row.sequenceNumber,
    status: row.status,
    originalJobTitle: row.originalJobTitle,
    evaluatedTitle: row.evaluatedTitle,
    classification: row.classification,
    matchedDecisionMakerCategory: row.matchedDecisionMakerCategory,
    reasoningSummary: row.reasoningSummary,
    reusedFromId: row.reusedFromId,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    retryCount: row.retryCount,
    evaluatedAt: row.evaluatedAt?.toISOString() ?? null,
    promptVersionId: row.promptVersionId,
    promptVersionNumber: row.promptVersion.version,
    contact: {
      fullName: row.lead.fullName,
      firstName: row.lead.firstName,
      lastName: row.lead.lastName,
      department: extractDepartmentFromOriginalData(
        (row.lead.originalData as Record<string, unknown> | null) ?? null
      ),
    },
    company: {
      originalName: row.companyIdentity.originalName,
      normalizedDomain: row.companyIdentity.normalizedDomain,
      industry: row.companyIdentity.industry,
      fitStatus: row.companyQualification.fitStatus,
      score: row.companyQualification.score,
    },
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

export async function getTitleQualificationResultDetail(
  campaignId: string,
  workspaceId: string,
  resultId: string
): Promise<TitleQualificationResultDetail> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const row = await db.titleQualification.findFirst({
    where: { id: resultId, campaignId },
    include: {
      lead: {
        select: {
          fullName: true,
          firstName: true,
          lastName: true,
          originalData: true,
        },
      },
      companyIdentity: {
        select: {
          originalName: true,
          normalizedDomain: true,
          industry: true,
        },
      },
      companyQualification: {
        select: {
          fitStatus: true,
          score: true,
          verdict: true,
          reasoningSummary: true,
        },
      },
      promptVersion: {
        select: { id: true, version: true, name: true },
      },
    },
  });

  if (!row) {
    throw new QualificationNotFoundError("Title qualification result not found.");
  }

  return {
    id: row.id,
    jobId: row.jobId,
    leadId: row.leadId,
    companyIdentityId: row.companyIdentityId,
    companyQualificationId: row.companyQualificationId,
    sequenceNumber: row.sequenceNumber,
    status: row.status,
    originalJobTitle: row.originalJobTitle,
    evaluatedTitle: row.evaluatedTitle,
    classification: row.classification,
    matchedDecisionMakerCategory: row.matchedDecisionMakerCategory,
    reasoningSummary: row.reasoningSummary,
    reusedFromId: row.reusedFromId,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    retryCount: row.retryCount,
    evaluatedAt: row.evaluatedAt?.toISOString() ?? null,
    promptVersionId: row.promptVersionId,
    promptVersionNumber: row.promptVersion.version,
    promptName: row.promptVersion.name,
    model: row.model,
    supportingEvidence: Array.isArray(row.supportingEvidence) ? row.supportingEvidence : [],
    uncertaintyNotes: row.uncertaintyNotes,
    companyVerdict: row.companyQualification.verdict,
    companyReasoningSummary: row.companyQualification.reasoningSummary,
    contact: {
      fullName: row.lead.fullName,
      firstName: row.lead.firstName,
      lastName: row.lead.lastName,
      department: extractDepartmentFromOriginalData(
        (row.lead.originalData as Record<string, unknown> | null) ?? null
      ),
    },
    company: {
      originalName: row.companyIdentity.originalName,
      normalizedDomain: row.companyIdentity.normalizedDomain,
      industry: row.companyIdentity.industry,
      fitStatus: row.companyQualification.fitStatus,
      score: row.companyQualification.score,
    },
  };
}
