import crypto from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma/client";
import { COMPANY_QUALIFICATION_CONFIG } from "@/lib/config";
import { getDb } from "@/lib/db";
import type { GeminiTransport } from "@/lib/ai/gemini-client";
import { icpProfileSchema, type IcpProfile } from "@/lib/ai/schemas/icp-schema";
import { evaluateSingleCompanyFit } from "@/lib/ai/services/company-qualifier";
import { requireCampaignForWorkspace } from "@/features/campaigns/server/campaign-service";
import { deduplicateCompaniesFromLeads } from "@/services/company/company-identity";
import type {
  CompanyFitConfidence,
  CompanyFitStatus,
  CompanyQualificationItemStatus,
  CompanyQualificationJobStatus,
} from "@/types";

export class QualificationPrerequisiteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QualificationPrerequisiteError";
  }
}

export class QualificationJobConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QualificationJobConflictError";
  }
}

export class QualificationNotFoundError extends Error {
  constructor(message = "Company qualification record not found.") {
    super(message);
    this.name = "QualificationNotFoundError";
  }
}

export interface CompanyQualificationStatusData {
  campaignId: string;
  campaignName: string;
  prerequisites: {
    icpApproved: boolean;
    companyPromptApproved: boolean;
    approvedPromptVersionId: string | null;
    approvedPromptVersionNumber: number | null;
    approvedPromptName: string | null;
    hasValidLeads: boolean;
    validLeadsCount: number;
  };
  job: {
    id: string;
    status: CompanyQualificationJobStatus;
    totalCompanies: number;
    processedCompanies: number;
    successfulCompanies: number;
    failedCompanies: number;
    batchSize: number;
    currentBatch: number;
    lastCompletedCheckpoint: number;
    promptVersionId: string;
    promptVersionNumber: number;
    promptName: string;
    cancelRequested: boolean;
    errorSummary: string | null;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
    breakdown: {
      STRONG_FIT: number;
      POTENTIAL_FIT: number;
      POOR_FIT: number;
      INSUFFICIENT_INFORMATION: number;
      FAILED: number;
      PENDING: number;
    };
  } | null;
}

export interface CompanyQualificationResultSummary {
  id: string;
  jobId: string;
  companyIdentityId: string;
  sequenceNumber: number;
  status: CompanyQualificationItemStatus;
  fitStatus: CompanyFitStatus | null;
  score: number | null;
  confidence: CompanyFitConfidence | null;
  verdict: string | null;
  keySignal: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  evaluatedAt: string | null;
  promptVersionId: string;
  promptVersionNumber: number;
  company: {
    originalName: string | null;
    normalizedName: string | null;
    normalizedDomain: string | null;
    originalDomain: string | null;
    industry: string | null;
    employeeCount: string | null;
    revenue: string | null;
    location: string | null;
    contactCount: number;
  };
}

export interface CompanyQualificationResultDetail extends CompanyQualificationResultSummary {
  reasoningSummary: string | null;
  criterionEvaluations: unknown[];
  positiveSignals: string[];
  negativeSignals: string[];
  missingInformation: string[];
  supportingEvidence: unknown[];
  disqualificationReasons: string[];
  uncertaintyNotes: string | null;
  model: string | null;
  promptName: string;
  companyDescription: string | null;
}

export async function getCompanyQualificationStatus(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<CompanyQualificationStatusData> {
  const campaign = await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const [analysis, companyPrompt, latestImport, job] = await Promise.all([
    db.icpAnalysis.findUnique({
      where: { campaignId },
      select: { id: true, status: true, approvedProfile: true },
    }),
    db.evaluationPrompt.findFirst({
      where: { campaignId, promptType: "COMPANY_FIT" },
      include: {
        versions: {
          where: { status: "APPROVED" },
          orderBy: { version: "desc" },
          take: 1,
        },
      },
    }),
    db.importJob.findFirst({
      where: { campaignId, status: "COMPLETED" },
      orderBy: { createdAt: "desc" },
      select: { id: true, remainingRows: true },
    }),
    db.companyQualificationJob.findFirst({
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

  const approvedPromptVersion = companyPrompt?.versions[0] ?? null;
  const icpApproved = Boolean(analysis?.status === "APPROVED" && analysis.approvedProfile);
  const validLeadsCount = latestImport?.remainingRows ?? 0;

  let jobSummary: CompanyQualificationStatusData["job"] = null;
  if (job) {
    const grouped = await db.companyQualification.groupBy({
      by: ["status", "fitStatus"],
      where: { jobId: job.id },
      _count: { _all: true },
    });

    const breakdown = {
      STRONG_FIT: 0,
      POTENTIAL_FIT: 0,
      POOR_FIT: 0,
      INSUFFICIENT_INFORMATION: 0,
      FAILED: 0,
      PENDING: 0,
    };

    for (const row of grouped) {
      if (row.status === "FAILED") {
        breakdown.FAILED += row._count._all;
      } else if (row.status === "PENDING" || row.status === "PROCESSING") {
        breakdown.PENDING += row._count._all;
      } else if (row.fitStatus) {
        breakdown[row.fitStatus] += row._count._all;
      }
    }

    jobSummary = {
      id: job.id,
      status: job.status,
      totalCompanies: job.totalCompanies,
      processedCompanies: job.processedCompanies,
      successfulCompanies: job.successfulCompanies,
      failedCompanies: job.failedCompanies,
      batchSize: job.batchSize,
      currentBatch: job.currentBatch,
      lastCompletedCheckpoint: job.lastCompletedCheckpoint,
      promptVersionId: job.promptVersionId,
      promptVersionNumber: job.promptVersion.version,
      promptName: job.promptVersion.name,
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
      icpApproved,
      companyPromptApproved: Boolean(approvedPromptVersion),
      approvedPromptVersionId: approvedPromptVersion?.id ?? null,
      approvedPromptVersionNumber: approvedPromptVersion?.version ?? null,
      approvedPromptName: approvedPromptVersion?.name ?? null,
      hasValidLeads: validLeadsCount > 0,
      validLeadsCount,
    },
    job: jobSummary,
  };
}

export async function startCompanyQualificationJob(
  campaignId: string,
  workspaceId: string,
  options?: { batchSize?: number }
): Promise<CompanyQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const existingActive = await db.companyQualificationJob.findFirst({
    where: {
      campaignId,
      status: { in: ["PENDING", "RUNNING"] },
    },
    select: { id: true },
  });

  if (existingActive) {
    throw new QualificationJobConflictError(
      "A company qualification job is already pending or running for this campaign."
    );
  }

  const [analysis, companyPrompt, latestImport] = await Promise.all([
    db.icpAnalysis.findUnique({ where: { campaignId } }),
    db.evaluationPrompt.findFirst({
      where: { campaignId, promptType: "COMPANY_FIT" },
      include: {
        versions: {
          where: { status: "APPROVED" },
          orderBy: { version: "desc" },
          take: 1,
        },
      },
    }),
    db.importJob.findFirst({
      where: { campaignId, status: "COMPLETED" },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    }),
  ]);

  if (!analysis || analysis.status !== "APPROVED" || !analysis.approvedProfile) {
    throw new QualificationPrerequisiteError(
      "Approve the campaign's ICP Intelligence profile before starting company qualification."
    );
  }

  const approvedIcp = icpProfileSchema.parse(analysis.approvedProfile);
  const approvedPromptVersion = companyPrompt?.versions[0] ?? null;

  if (!approvedPromptVersion) {
    throw new QualificationPrerequisiteError(
      "Approve a Company Fit Prompt version in Prompt Studio before starting qualification."
    );
  }

  if (!latestImport) {
    throw new QualificationPrerequisiteError(
      "Import and preprocess a lead CSV before starting company qualification."
    );
  }

  const validLeads = await db.lead.findMany({
    where: {
      campaignId,
      importJobId: latestImport.id,
      preprocessingStatus: "VALID",
    },
    orderBy: { sourceRowNumber: "asc" },
    select: {
      id: true,
      companyName: true,
      companyDomain: true,
      companyDescription: true,
      industry: true,
      employeeCount: true,
      location: true,
      originalData: true,
    },
  });

  if (validLeads.length === 0) {
    throw new QualificationPrerequisiteError("No valid preprocessed leads were found to qualify.");
  }

  const uniqueCompanies = deduplicateCompaniesFromLeads(
    validLeads.map((lead) => ({
      ...lead,
      originalData: (lead.originalData as Record<string, unknown>) ?? {},
    }))
  );

  const batchSize = options?.batchSize ?? COMPANY_QUALIFICATION_CONFIG.batchSize;

  const createdJob = await db.$transaction(async (tx) => {
    const companyIdsByKey = new Map<string, string>();

    for (const company of uniqueCompanies) {
      const identity = await tx.companyIdentity.upsert({
        where: {
          campaignId_importJobId_identityKey: {
            campaignId,
            importJobId: latestImport.id,
            identityKey: company.identityKey,
          },
        },
        create: {
          campaignId,
          importJobId: latestImport.id,
          identityKey: company.identityKey,
          normalizedName: company.normalizedName,
          normalizedDomain: company.normalizedDomain,
          originalName: company.originalName,
          originalDomain: company.originalDomain,
          industry: company.industry,
          employeeCount: company.employeeCount,
          revenue: company.revenue,
          location: company.location,
          companyDescription: company.companyDescription,
          sourceData: company.sourceData as Prisma.InputJsonValue,
          contactCount: company.contactCount,
        },
        update: {
          normalizedName: company.normalizedName,
          normalizedDomain: company.normalizedDomain,
          originalName: company.originalName,
          originalDomain: company.originalDomain,
          industry: company.industry,
          employeeCount: company.employeeCount,
          revenue: company.revenue,
          location: company.location,
          companyDescription: company.companyDescription,
          sourceData: company.sourceData as Prisma.InputJsonValue,
          contactCount: company.contactCount,
        },
      });

      companyIdsByKey.set(company.identityKey, identity.id);

      await tx.lead.updateMany({
        where: { id: { in: company.leadIds } },
        data: { companyIdentityId: identity.id },
      });
    }

    const job = await tx.companyQualificationJob.create({
      data: {
        campaignId,
        importJobId: latestImport.id,
        promptVersionId: approvedPromptVersion.id,
        icpAnalysisId: analysis.id,
        icpSnapshot: approvedIcp as unknown as Prisma.InputJsonValue,
        status: "PENDING",
        totalCompanies: uniqueCompanies.length,
        batchSize,
      },
    });

    await tx.companyQualification.createMany({
      data: uniqueCompanies.map((company, index) => ({
        campaignId,
        companyIdentityId: companyIdsByKey.get(company.identityKey)!,
        jobId: job.id,
        promptVersionId: approvedPromptVersion.id,
        sequenceNumber: index + 1,
        status: "PENDING",
      })),
    });

    return job;
  });

  return getCompanyQualificationStatus(campaignId, workspaceId, createdJob.id);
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

export async function processCompanyQualificationChunk(params: {
  campaignId: string;
  workspaceId: string;
  jobId?: string;
  batchSize?: number;
  transport?: GeminiTransport;
}): Promise<CompanyQualificationStatusData> {
  await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const job = await db.companyQualificationJob.findFirst({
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
    throw new QualificationNotFoundError("No company qualification job found for this campaign.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED"
  ) {
    return getCompanyQualificationStatus(params.campaignId, params.workspaceId, job.id);
  }

  if (job.cancelRequested) {
    await db.companyQualificationJob.update({
      where: { id: job.id },
      data: { status: "CANCELLED" },
    });
    return getCompanyQualificationStatus(params.campaignId, params.workspaceId, job.id);
  }

  const lockId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + COMPANY_QUALIFICATION_CONFIG.lockLeaseMs);

  const lockResult = await db.companyQualificationJob.updateMany({
    where: {
      id: job.id,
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
    throw new QualificationJobConflictError(
      "Another qualification chunk is currently processing for this job."
    );
  }

  try {
    const approvedIcp: IcpProfile = icpProfileSchema.parse(job.icpSnapshot);
    const chunkSize = params.batchSize ?? job.batchSize;

    const pendingItems = await db.companyQualification.findMany({
      where: {
        jobId: job.id,
        status: "PENDING",
      },
      orderBy: { sequenceNumber: "asc" },
      take: chunkSize,
      include: {
        companyIdentity: true,
      },
    });

    let quotaExhausted = false;

    if (pendingItems.length > 0) {
      await db.companyQualification.updateMany({
        where: { id: { in: pendingItems.map((item) => item.id) } },
        data: { status: "PROCESSING" },
      });

      await runWithConcurrency(
        pendingItems,
        COMPANY_QUALIFICATION_CONFIG.concurrency,
        async (item) => {
          if (quotaExhausted) {
            await db.companyQualification.update({
              where: { id: item.id },
              data: { status: "PENDING" },
            });
            return;
          }

          try {
            const evaluated = await evaluateSingleCompanyFit({
              company: {
                companyName: item.companyIdentity.originalName,
                normalizedDomain: item.companyIdentity.normalizedDomain,
                originalDomain: item.companyIdentity.originalDomain,
                industry: item.companyIdentity.industry,
                employeeCount: item.companyIdentity.employeeCount,
                revenue: item.companyIdentity.revenue,
                location: item.companyIdentity.location,
                companyDescription: item.companyIdentity.companyDescription,
                contactCount: item.companyIdentity.contactCount,
              },
              approvedIcp,
              approvedPromptContent: job.promptVersion.content,
              transport: params.transport,
            });

            const out = evaluated.output;
            const keySignal =
              out.positiveSignals[0] ??
              out.disqualificationReasons[0] ??
              out.negativeSignals[0] ??
              out.missingInformation[0] ??
              out.verdict;

            await db.companyQualification.update({
              where: { id: item.id },
              data: {
                status: "COMPLETED",
                fitStatus: out.companyFitStatus,
                score: out.companyFitScore,
                confidence: out.confidence,
                verdict: out.verdict,
                reasoningSummary: out.reasoningSummary,
                keySignal: keySignal.slice(0, 240),
                criterionEvaluations: out.criterionEvaluations as unknown as Prisma.InputJsonValue,
                positiveSignals: out.positiveSignals as unknown as Prisma.InputJsonValue,
                negativeSignals: out.negativeSignals as unknown as Prisma.InputJsonValue,
                missingInformation: out.missingInformation as unknown as Prisma.InputJsonValue,
                supportingEvidence: out.supportingEvidence as unknown as Prisma.InputJsonValue,
                disqualificationReasons:
                  out.disqualificationReasons as unknown as Prisma.InputJsonValue,
                uncertaintyNotes: out.uncertaintyNotes,
                rawOutput: { rawText: evaluated.rawText } as Prisma.InputJsonValue,
                model: evaluated.model,
                errorCode: null,
                errorMessage: null,
                evaluatedAt: new Date(),
              },
            });
          } catch (err: unknown) {
            const errorCode =
              typeof err === "object" && err !== null && "code" in err
                ? String((err as { code?: unknown }).code)
                : "AI_PROVIDER_ERROR";
            const errorMessage =
              err instanceof Error ? err.message : "Company evaluation failed unexpectedly.";

            if (errorCode === "AI_QUOTA_EXHAUSTED") {
              quotaExhausted = true;
            }

            await db.companyQualification.update({
              where: { id: item.id },
              data: {
                status: "FAILED",
                errorCode,
                errorMessage,
                retryCount: { increment: 1 },
                evaluatedAt: new Date(),
              },
            });
          }
        }
      );
    }

    const [latestJobState, statusCounts, maxSeqAgg] = await Promise.all([
      db.companyQualificationJob.findUnique({
        where: { id: job.id },
        select: { cancelRequested: true, currentBatch: true },
      }),
      db.companyQualification.groupBy({
        by: ["status"],
        where: { jobId: job.id },
        _count: { _all: true },
      }),
      db.companyQualification.aggregate({
        where: { jobId: job.id, status: { in: ["COMPLETED", "FAILED"] } },
        _max: { sequenceNumber: true },
      }),
    ]);

    let successfulCompanies = 0;
    let failedCompanies = 0;
    let pendingRemaining = 0;

    for (const row of statusCounts) {
      if (row.status === "COMPLETED") successfulCompanies += row._count._all;
      else if (row.status === "FAILED") failedCompanies += row._count._all;
      else pendingRemaining += row._count._all;
    }

    const processedCompanies = successfulCompanies + failedCompanies;
    const cancelRequested = Boolean(latestJobState?.cancelRequested);
    const nextBatch =
      (latestJobState?.currentBatch ?? job.currentBatch) + (pendingItems.length > 0 ? 1 : 0);
    const checkpoint = maxSeqAgg._max.sequenceNumber ?? job.lastCompletedCheckpoint;

    let nextStatus: CompanyQualificationJobStatus = "RUNNING";
    let completedAt: Date | null = null;
    let errorSummary: string | null = null;

    if (cancelRequested) {
      nextStatus = "CANCELLED";
    } else if (quotaExhausted && pendingRemaining > 0) {
      nextStatus = "PAUSED";
      errorSummary =
        "Paused automatically because Gemini API quota was exhausted. Retry or resume once quota is restored.";
    } else if (pendingRemaining === 0) {
      nextStatus = failedCompanies > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED";
      completedAt = new Date();
    }

    await db.companyQualificationJob.update({
      where: { id: job.id },
      data: {
        status: nextStatus,
        processedCompanies,
        successfulCompanies,
        failedCompanies,
        currentBatch: nextBatch,
        lastCompletedCheckpoint: checkpoint,
        errorSummary,
        completedAt,
      },
    });

    return getCompanyQualificationStatus(params.campaignId, params.workspaceId, job.id);
  } finally {
    await db.companyQualificationJob.updateMany({
      where: { id: job.id, activeLockId: lockId },
      data: { activeLockId: null, lockExpiresAt: null },
    });
  }
}

export async function retryFailedCompanyQualifications(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<CompanyQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.companyQualificationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No company qualification job found to retry.");
  }

  if (job.activeLockId && job.lockExpiresAt && job.lockExpiresAt > new Date()) {
    throw new QualificationJobConflictError(
      "Cannot retry while an active qualification chunk is currently running."
    );
  }

  await db.$transaction(async (tx) => {
    await tx.companyQualification.updateMany({
      where: { jobId: job.id, status: "FAILED" },
      data: {
        status: "PENDING",
        errorCode: null,
        errorMessage: null,
      },
    });

    const successfulCount = await tx.companyQualification.count({
      where: { jobId: job.id, status: "COMPLETED" },
    });

    await tx.companyQualificationJob.update({
      where: { id: job.id },
      data: {
        status: "PENDING",
        processedCompanies: successfulCount,
        successfulCompanies: successfulCount,
        failedCompanies: 0,
        cancelRequested: false,
        errorSummary: null,
        completedAt: null,
      },
    });
  });

  return getCompanyQualificationStatus(campaignId, workspaceId, job.id);
}

export async function cancelCompanyQualificationJob(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<CompanyQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.companyQualificationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No company qualification job found to cancel.");
  }

  const hasLiveLock = Boolean(
    job.activeLockId && job.lockExpiresAt && job.lockExpiresAt > new Date()
  );

  await db.companyQualificationJob.update({
    where: { id: job.id },
    data: {
      cancelRequested: true,
      ...(!hasLiveLock && job.status !== "COMPLETED" && job.status !== "COMPLETED_WITH_ERRORS"
        ? { status: "CANCELLED" }
        : {}),
    },
  });

  return getCompanyQualificationStatus(campaignId, workspaceId, job.id);
}

export async function listCompanyQualificationResults(params: {
  campaignId: string;
  workspaceId: string;
  jobId?: string;
  filter:
    "ALL" | "STRONG_FIT" | "POTENTIAL_FIT" | "POOR_FIT" | "INSUFFICIENT_INFORMATION" | "FAILED";
  search?: string;
  page: number;
  pageSize: number;
}) {
  await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const targetJob = await db.companyQualificationJob.findFirst({
    where: {
      campaignId: params.campaignId,
      ...(params.jobId ? { id: params.jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  if (!targetJob) {
    return {
      items: [] as CompanyQualificationResultSummary[],
      pagination: {
        page: params.page,
        pageSize: params.pageSize,
        total: 0,
        totalPages: 1,
      },
    };
  }

  const where: Prisma.CompanyQualificationWhereInput = {
    jobId: targetJob.id,
    campaignId: params.campaignId,
    ...(params.filter === "FAILED"
      ? { status: "FAILED" }
      : params.filter !== "ALL"
        ? { fitStatus: params.filter }
        : {}),
    ...(params.search
      ? {
          companyIdentity: {
            OR: [
              { originalName: { contains: params.search, mode: "insensitive" } },
              { normalizedName: { contains: params.search, mode: "insensitive" } },
              { normalizedDomain: { contains: params.search, mode: "insensitive" } },
            ],
          },
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    db.companyQualification.count({ where }),
    db.companyQualification.findMany({
      where,
      orderBy: [{ sequenceNumber: "asc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: {
        companyIdentity: true,
        promptVersion: {
          select: { id: true, version: true },
        },
      },
    }),
  ]);

  const items: CompanyQualificationResultSummary[] = rows.map((row) => ({
    id: row.id,
    jobId: row.jobId,
    companyIdentityId: row.companyIdentityId,
    sequenceNumber: row.sequenceNumber,
    status: row.status,
    fitStatus: row.fitStatus,
    score: row.score,
    confidence: row.confidence,
    verdict: row.verdict,
    keySignal: row.keySignal,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    retryCount: row.retryCount,
    evaluatedAt: row.evaluatedAt?.toISOString() ?? null,
    promptVersionId: row.promptVersionId,
    promptVersionNumber: row.promptVersion.version,
    company: {
      originalName: row.companyIdentity.originalName,
      normalizedName: row.companyIdentity.normalizedName,
      normalizedDomain: row.companyIdentity.normalizedDomain,
      originalDomain: row.companyIdentity.originalDomain,
      industry: row.companyIdentity.industry,
      employeeCount: row.companyIdentity.employeeCount,
      revenue: row.companyIdentity.revenue,
      location: row.companyIdentity.location,
      contactCount: row.companyIdentity.contactCount,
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

export async function getCompanyQualificationResultDetail(
  campaignId: string,
  workspaceId: string,
  resultId: string
): Promise<CompanyQualificationResultDetail> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const row = await db.companyQualification.findFirst({
    where: { id: resultId, campaignId },
    include: {
      companyIdentity: true,
      promptVersion: {
        select: { id: true, version: true, name: true },
      },
    },
  });

  if (!row) {
    throw new QualificationNotFoundError("Company qualification result not found.");
  }

  return {
    id: row.id,
    jobId: row.jobId,
    companyIdentityId: row.companyIdentityId,
    sequenceNumber: row.sequenceNumber,
    status: row.status,
    fitStatus: row.fitStatus,
    score: row.score,
    confidence: row.confidence,
    verdict: row.verdict,
    keySignal: row.keySignal,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    retryCount: row.retryCount,
    evaluatedAt: row.evaluatedAt?.toISOString() ?? null,
    promptVersionId: row.promptVersionId,
    promptVersionNumber: row.promptVersion.version,
    promptName: row.promptVersion.name,
    model: row.model,
    reasoningSummary: row.reasoningSummary,
    criterionEvaluations: Array.isArray(row.criterionEvaluations) ? row.criterionEvaluations : [],
    positiveSignals: Array.isArray(row.positiveSignals) ? (row.positiveSignals as string[]) : [],
    negativeSignals: Array.isArray(row.negativeSignals) ? (row.negativeSignals as string[]) : [],
    missingInformation: Array.isArray(row.missingInformation)
      ? (row.missingInformation as string[])
      : [],
    supportingEvidence: Array.isArray(row.supportingEvidence) ? row.supportingEvidence : [],
    disqualificationReasons: Array.isArray(row.disqualificationReasons)
      ? (row.disqualificationReasons as string[])
      : [],
    uncertaintyNotes: row.uncertaintyNotes,
    companyDescription: row.companyIdentity.companyDescription,
    company: {
      originalName: row.companyIdentity.originalName,
      normalizedName: row.companyIdentity.normalizedName,
      normalizedDomain: row.companyIdentity.normalizedDomain,
      originalDomain: row.companyIdentity.originalDomain,
      industry: row.companyIdentity.industry,
      employeeCount: row.companyIdentity.employeeCount,
      revenue: row.companyIdentity.revenue,
      location: row.companyIdentity.location,
      contactCount: row.companyIdentity.contactCount,
    },
  };
}
