import crypto from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma/client";
import { FINAL_QUALIFICATION_CONFIG } from "@/lib/config";
import { getDb } from "@/lib/db";
import { requireCampaignForWorkspace } from "@/features/campaigns/server/campaign-service";
import {
  QualificationJobConflictError,
  QualificationNotFoundError,
  QualificationPrerequisiteError,
} from "@/features/qualification/server/company-qualification-service";
import {
  buildCsvExportFilename,
  createPaginatedCsvStream,
  formatQualifiedLeadCsvRow,
} from "@/services/export/csv-export";
import type {
  CompanyFitStatus,
  DomainMatchCheckResult,
  FinalQualificationDecision,
  FinalQualificationItemStatus,
  FinalQualificationJobStatus,
  PersonalEmailCheckResult,
  PostFitOverallStatus,
  TitleFitClassification,
} from "@/types";

export interface FinalFunnelSummary {
  importJobId: string | null;
  companyQualificationJobId: string | null;
  titleQualificationJobId: string | null;
  postFitValidationJobId: string | null;
  finalQualificationJobId: string | null;
  totalImportedLeads: number;
  blankEmailExclusions: number;
  malformedEmailExclusions: number;
  duplicateEmailExclusions: number;
  remainingAfterPreprocessing: number;
  companyFitStrongOrPotentialCompanies: number;
  companyFitPoorOrInsufficientCompanies: number;
  companyFitFailedCompanies: number;
  leadsExcludedAtCompanyOrTitleGate: number;
  titleFitCount: number;
  titleNoFitCount: number;
  titleFailedCount: number;
  personalEmailExclusions: number;
  domainMismatchExclusions: number;
  unverifiableValidationRecords: number;
  postFitPassedCount: number;
  postFitFailedCount: number;
  totalEligibleForFinal: number;
  finalQualifiedLeads: number;
  finalExcludedLeads: number;
  finalFailedRecords: number;
  isFrozenSnapshot: boolean;
  reconciliationNotes: string[];
}

export interface FinalQualificationStatusData {
  campaignId: string;
  campaignName: string;
  prerequisites: {
    importCompleted: boolean;
    companyFitCompleted: boolean;
    titleFitCompleted: boolean;
    postFitValidationCompleted: boolean;
    upstreamConsistent: boolean;
    consistencyError: string | null;
    importJobId: string | null;
    companyQualificationJobId: string | null;
    titleQualificationJobId: string | null;
    postFitValidationJobId: string | null;
    companyPromptVersionId: string | null;
    companyPromptVersionNumber: number | null;
    companyPromptName: string | null;
    titlePromptVersionId: string | null;
    titlePromptVersionNumber: number | null;
    titlePromptName: string | null;
    hasEligibleLeads: boolean;
    eligibleLeadsCount: number;
  };
  funnel: FinalFunnelSummary;
  job: {
    id: string;
    importJobId: string;
    companyQualificationJobId: string;
    titleQualificationJobId: string;
    postFitValidationJobId: string;
    companyPromptVersionId: string;
    companyPromptVersionNumber: number;
    companyPromptName: string;
    titlePromptVersionId: string;
    titlePromptVersionNumber: number;
    titlePromptName: string;
    status: FinalQualificationJobStatus;
    totalEligibleLeads: number;
    processedLeads: number;
    qualifiedCount: number;
    excludedCount: number;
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
  } | null;
}

export interface FinalQualifiedLeadSummary {
  id: string;
  jobId: string;
  leadId: string;
  sequenceNumber: number;
  status: FinalQualificationItemStatus;
  decision: FinalQualificationDecision | null;
  originalPersonName: string | null;
  cleanedPersonName: string | null;
  originalJobTitle: string;
  evaluatedJobTitle: string;
  originalCompanyName: string | null;
  cleanedCompanyName: string | null;
  email: string;
  emailDomain: string | null;
  companyDomain: string | null;
  companyFitStatus: CompanyFitStatus;
  companyFitScore: number | null;
  titleFitClassification: TitleFitClassification;
  matchedDecisionMakerCategory: string | null;
  personalEmailResult: PersonalEmailCheckResult;
  domainMatchResult: DomainMatchCheckResult;
  postFitOverallStatus: PostFitOverallStatus;
  companyPromptVersionNumber: number;
  titlePromptVersionNumber: number;
  qualifiedAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
}

export interface FinalQualifiedLeadDetail extends FinalQualifiedLeadSummary {
  importJobId: string;
  companyQualificationId: string;
  titleQualificationId: string;
  postFitValidationId: string;
  companyFitReasoning: string | null;
  titleFitReasoning: string | null;
  domainMatchExplanation: string | null;
  companyPromptVersionId: string;
  companyPromptName: string;
  titlePromptVersionId: string;
  titlePromptName: string;
  auditMetadata: unknown;
}

interface VerifiedUpstreamCandidate {
  leadId: string;
  companyQualificationId: string;
  titleQualificationId: string;
  postFitValidationId: string;
  originalPersonName: string | null;
  cleanedPersonName: string | null;
  originalJobTitle: string;
  evaluatedJobTitle: string;
  originalCompanyName: string | null;
  cleanedCompanyName: string | null;
  email: string;
  emailDomain: string | null;
  companyDomain: string | null;
  companyFitStatus: CompanyFitStatus;
  companyFitScore: number | null;
  companyFitReasoning: string | null;
  titleFitClassification: TitleFitClassification;
  matchedDecisionMakerCategory: string | null;
  titleFitReasoning: string | null;
  personalEmailResult: PersonalEmailCheckResult;
  domainMatchResult: DomainMatchCheckResult;
  domainMatchExplanation: string | null;
  postFitOverallStatus: PostFitOverallStatus;
  auditMetadata: Record<string, unknown>;
}

const VALID_COMPANY_FITS = new Set<CompanyFitStatus>(["STRONG_FIT", "POTENTIAL_FIT"]);
const VALID_PERSONAL_RESULTS = new Set<PersonalEmailCheckResult>([
  "CORPORATE_EMAIL",
  "PERSONAL_DOMAIN_EXCEPTION",
]);
const VALID_DOMAIN_MATCHES = new Set<DomainMatchCheckResult>([
  "EXACT_MATCH",
  "SUBDOMAIN_MATCH",
  "CROSS_TLD_MATCH",
]);

function isCandidateStrictlyQualified(params: {
  campaignId: string;
  importJobId: string;
  companyJobId: string;
  titleJobId: string;
  postFitJobId: string;
  row: {
    id: string;
    campaignId: string;
    jobId: string;
    status: string;
    overallStatus: string | null;
    personalEmailResult: string | null;
    domainMatchResult: string | null;
    lead: {
      id: string;
      campaignId: string;
      importJobId: string;
      preprocessingStatus: string;
    };
    companyQualification: {
      id: string;
      campaignId: string;
      jobId: string;
      status: string;
      fitStatus: string | null;
    };
    titleQualification: {
      id: string;
      campaignId: string;
      jobId: string;
      status: string;
      classification: string | null;
    };
  };
}): boolean {
  const { campaignId, importJobId, companyJobId, titleJobId, postFitJobId, row } = params;

  if (row.campaignId !== campaignId || row.jobId !== postFitJobId) return false;
  if (row.status !== "COMPLETED" || row.overallStatus !== "PASSED") return false;
  if (
    !row.personalEmailResult ||
    !VALID_PERSONAL_RESULTS.has(row.personalEmailResult as PersonalEmailCheckResult)
  ) {
    return false;
  }
  if (
    !row.domainMatchResult ||
    !VALID_DOMAIN_MATCHES.has(row.domainMatchResult as DomainMatchCheckResult)
  ) {
    return false;
  }

  if (
    row.lead.campaignId !== campaignId ||
    row.lead.importJobId !== importJobId ||
    row.lead.preprocessingStatus !== "VALID"
  ) {
    return false;
  }

  if (
    row.companyQualification.campaignId !== campaignId ||
    row.companyQualification.jobId !== companyJobId ||
    row.companyQualification.status !== "COMPLETED" ||
    !row.companyQualification.fitStatus ||
    !VALID_COMPANY_FITS.has(row.companyQualification.fitStatus as CompanyFitStatus)
  ) {
    return false;
  }

  if (
    row.titleQualification.campaignId !== campaignId ||
    row.titleQualification.jobId !== titleJobId ||
    row.titleQualification.status !== "COMPLETED" ||
    row.titleQualification.classification !== "FIT"
  ) {
    return false;
  }

  return true;
}

async function resolveFinalQualificationContext(campaignId: string) {
  const db = getDb();

  const [importJob, companyJob, latestAnyTitleJob, latestAnyPostFitJob] = await Promise.all([
    db.importJob.findFirst({
      where: { campaignId, status: "COMPLETED" },
      orderBy: { createdAt: "desc" },
    }),
    db.companyQualificationJob.findFirst({
      where: { campaignId, status: { in: ["COMPLETED", "COMPLETED_WITH_ERRORS"] } },
      orderBy: { createdAt: "desc" },
      include: {
        promptVersion: {
          select: { id: true, version: true, name: true },
        },
      },
    }),
    db.titleQualificationJob.findFirst({
      where: { campaignId, status: { in: ["COMPLETED", "COMPLETED_WITH_ERRORS"] } },
      orderBy: { createdAt: "desc" },
      include: {
        promptVersion: {
          select: { id: true, version: true, name: true },
        },
      },
    }),
    db.postFitValidationJob.findFirst({
      where: { campaignId, status: { in: ["COMPLETED", "COMPLETED_WITH_ERRORS"] } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  let consistencyError: string | null = null;
  let alignedTitleJob: typeof latestAnyTitleJob = null;
  let alignedPostFitJob: typeof latestAnyPostFitJob = null;

  if (importJob && companyJob) {
    if (companyJob.importJobId !== importJob.id) {
      consistencyError =
        "The latest Company Fit run belongs to an older CSV import. Re-run Company Fit for the active dataset.";
    } else if (latestAnyTitleJob) {
      if (latestAnyTitleJob.companyQualificationJobId !== companyJob.id) {
        consistencyError =
          "The latest Title Fit run references an older Company Fit run. Complete Title Fit against the active Company Fit run before finalizing.";
      } else {
        alignedTitleJob = latestAnyTitleJob;
      }
    }

    if (alignedTitleJob && latestAnyPostFitJob) {
      if (
        latestAnyPostFitJob.companyQualificationJobId !== companyJob.id ||
        latestAnyPostFitJob.titleQualificationJobId !== alignedTitleJob.id
      ) {
        consistencyError =
          "The latest Post-Fit Validation run references older Company Fit or Title Fit runs. Re-run Post-Fit Checks for consistency.";
      } else {
        alignedPostFitJob = latestAnyPostFitJob;
      }
    }
  }

  let companyStrongOrPotential = 0;
  let companyPoorOrInsufficient = 0;
  let companyFailed = 0;

  if (companyJob) {
    const companyGroups = await db.companyQualification.groupBy({
      by: ["status", "fitStatus"],
      where: { jobId: companyJob.id },
      _count: { _all: true },
    });
    for (const row of companyGroups) {
      if (row.status === "FAILED") {
        companyFailed += row._count._all;
      } else if (row.fitStatus === "STRONG_FIT" || row.fitStatus === "POTENTIAL_FIT") {
        companyStrongOrPotential += row._count._all;
      } else if (row.fitStatus === "POOR_FIT" || row.fitStatus === "INSUFFICIENT_INFORMATION") {
        companyPoorOrInsufficient += row._count._all;
      }
    }
  }

  // Strictly count qualifying candidates using DB-filtered count rather than loading all rows
  let strictEligibleCount = 0;
  if (importJob && companyJob && alignedTitleJob && alignedPostFitJob && !consistencyError) {
    strictEligibleCount = await db.postFitValidation.count({
      where: {
        jobId: alignedPostFitJob.id,
        campaignId,
        status: "COMPLETED",
        overallStatus: "PASSED",
        personalEmailResult: { in: ["CORPORATE_EMAIL", "PERSONAL_DOMAIN_EXCEPTION"] },
        domainMatchResult: { in: ["EXACT_MATCH", "SUBDOMAIN_MATCH", "CROSS_TLD_MATCH"] },
        lead: {
          campaignId,
          importJobId: importJob.id,
          preprocessingStatus: "VALID",
        },
        companyQualification: {
          campaignId,
          jobId: companyJob.id,
          status: "COMPLETED",
          fitStatus: { in: ["STRONG_FIT", "POTENTIAL_FIT"] },
        },
        titleQualification: {
          campaignId,
          jobId: alignedTitleJob.id,
          status: "COMPLETED",
          classification: "FIT",
        },
      },
    });
  }

  const remainingAfterPreprocessing = importJob?.remainingRows ?? 0;
  const titleTotalEligible = alignedTitleJob?.totalEligibleLeads ?? 0;
  const leadsExcludedAtCompanyOrTitleGate = alignedTitleJob
    ? Math.max(0, remainingAfterPreprocessing - titleTotalEligible)
    : 0;

  const liveFunnel: FinalFunnelSummary = {
    importJobId: importJob?.id ?? null,
    companyQualificationJobId: companyJob?.id ?? null,
    titleQualificationJobId: alignedTitleJob?.id ?? null,
    postFitValidationJobId: alignedPostFitJob?.id ?? null,
    finalQualificationJobId: null,
    totalImportedLeads: importJob?.totalRows ?? 0,
    blankEmailExclusions: importJob?.blankEmailCount ?? 0,
    malformedEmailExclusions: importJob?.malformedEmailCount ?? 0,
    duplicateEmailExclusions: importJob?.duplicateEmailCount ?? 0,
    remainingAfterPreprocessing,
    companyFitStrongOrPotentialCompanies: companyStrongOrPotential,
    companyFitPoorOrInsufficientCompanies: companyPoorOrInsufficient,
    companyFitFailedCompanies: companyFailed,
    leadsExcludedAtCompanyOrTitleGate,
    titleFitCount: alignedTitleJob?.fitCount ?? 0,
    titleNoFitCount: alignedTitleJob?.noFitCount ?? 0,
    titleFailedCount: alignedTitleJob?.failedCount ?? 0,
    personalEmailExclusions: alignedPostFitJob?.rejectedPersonalEmailCount ?? 0,
    domainMismatchExclusions: alignedPostFitJob?.rejectedDomainMismatchCount ?? 0,
    unverifiableValidationRecords: alignedPostFitJob?.unverifiableCount ?? 0,
    postFitPassedCount: alignedPostFitJob?.passedCount ?? 0,
    postFitFailedCount: alignedPostFitJob?.failedCount ?? 0,
    totalEligibleForFinal: strictEligibleCount,
    finalQualifiedLeads: 0,
    finalExcludedLeads: importJob ? Math.max(0, importJob.totalRows - strictEligibleCount) : 0,
    finalFailedRecords: 0,
    isFrozenSnapshot: false,
    reconciliationNotes: [
      "CSV preprocessing excludes blank, malformed, and duplicate emails sequentially from total imported rows.",
      "Company Fit evaluates unique deduplicated companies before expanding back to contact leads.",
      "Title Fit excludes leads from Poor Fit, Insufficient Information, or failed companies plus contacts missing a usable job title.",
      "Post-Fit Checks evaluate only leads that passed Company Fit (Strong/Potential Fit) and Title Fit (FIT), classifying Personal Email, Domain Mismatch, and Unverifiable records distinctly.",
    ],
  };

  return {
    importJob,
    companyJob,
    titleJob: alignedTitleJob,
    postFitJob: alignedPostFitJob,
    consistencyError,
    strictEligibleCount,
    liveFunnel,
  };
}

function hydrateFunnelFromJob(
  job: {
    id: string;
    funnelSnapshot: unknown;
    totalEligibleLeads: number;
    qualifiedCount: number;
    excludedCount: number;
    failedCount: number;
  },
  fallback: FinalFunnelSummary
): FinalFunnelSummary {
  if (typeof job.funnelSnapshot === "object" && job.funnelSnapshot !== null) {
    const raw = job.funnelSnapshot as Partial<FinalFunnelSummary>;
    return {
      ...fallback,
      ...raw,
      finalQualificationJobId: job.id,
      totalEligibleForFinal: job.totalEligibleLeads,
      finalQualifiedLeads: job.qualifiedCount,
      finalExcludedLeads: Math.max(
        0,
        (raw.totalImportedLeads ?? fallback.totalImportedLeads) -
          job.qualifiedCount -
          job.failedCount
      ),
      finalFailedRecords: job.failedCount,
      isFrozenSnapshot: true,
    };
  }
  return {
    ...fallback,
    finalQualificationJobId: job.id,
    totalEligibleForFinal: job.totalEligibleLeads,
    finalQualifiedLeads: job.qualifiedCount,
    finalFailedRecords: job.failedCount,
    isFrozenSnapshot: true,
  };
}

export async function getFinalQualificationStatus(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<FinalQualificationStatusData> {
  const campaign = await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const [ctx, job] = await Promise.all([
    resolveFinalQualificationContext(campaignId),
    db.finalQualificationJob.findFirst({
      where: {
        campaignId,
        ...(jobId ? { id: jobId } : {}),
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  if (jobId && !job) {
    throw new QualificationNotFoundError("Final qualification job not found for this campaign.");
  }

  const funnel = job ? hydrateFunnelFromJob(job, ctx.liveFunnel) : ctx.liveFunnel;

  const jobSummary: FinalQualificationStatusData["job"] = job
    ? {
        id: job.id,
        importJobId: job.importJobId,
        companyQualificationJobId: job.companyQualificationJobId,
        titleQualificationJobId: job.titleQualificationJobId,
        postFitValidationJobId: job.postFitValidationJobId,
        companyPromptVersionId: job.companyPromptVersionId,
        companyPromptVersionNumber: job.companyPromptVersionNumber,
        companyPromptName: job.companyPromptName,
        titlePromptVersionId: job.titlePromptVersionId,
        titlePromptVersionNumber: job.titlePromptVersionNumber,
        titlePromptName: job.titlePromptName,
        status: job.status,
        totalEligibleLeads: job.totalEligibleLeads,
        processedLeads: job.processedLeads,
        qualifiedCount: job.qualifiedCount,
        excludedCount: job.excludedCount,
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
      }
    : null;

  return {
    campaignId: campaign.id,
    campaignName: campaign.name,
    prerequisites: {
      importCompleted: Boolean(ctx.importJob),
      companyFitCompleted: Boolean(ctx.companyJob),
      titleFitCompleted: Boolean(ctx.titleJob),
      postFitValidationCompleted: Boolean(ctx.postFitJob),
      upstreamConsistent: ctx.consistencyError === null,
      consistencyError: ctx.consistencyError,
      importJobId: ctx.importJob?.id ?? null,
      companyQualificationJobId: ctx.companyJob?.id ?? null,
      titleQualificationJobId: ctx.titleJob?.id ?? null,
      postFitValidationJobId: ctx.postFitJob?.id ?? null,
      companyPromptVersionId: ctx.companyJob?.promptVersionId ?? null,
      companyPromptVersionNumber: ctx.companyJob?.promptVersion.version ?? null,
      companyPromptName: ctx.companyJob?.promptVersion.name ?? null,
      titlePromptVersionId: ctx.titleJob?.promptVersionId ?? null,
      titlePromptVersionNumber: ctx.titleJob?.promptVersion.version ?? null,
      titlePromptName: ctx.titleJob?.promptVersion.name ?? null,
      hasEligibleLeads: ctx.strictEligibleCount > 0,
      eligibleLeadsCount: ctx.strictEligibleCount,
    },
    funnel,
    job: jobSummary,
  };
}

export async function getFinalFunnelSummary(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<FinalFunnelSummary> {
  const status = await getFinalQualificationStatus(campaignId, workspaceId, jobId);
  return status.funnel;
}

export async function startFinalQualificationJob(
  campaignId: string,
  workspaceId: string,
  options?: { batchSize?: number }
): Promise<FinalQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const existingActive = await db.finalQualificationJob.findFirst({
    where: {
      campaignId,
      status: { in: ["PENDING", "RUNNING", "PAUSED"] },
    },
    select: { id: true, status: true },
  });

  if (existingActive) {
    throw new QualificationJobConflictError(
      existingActive.status === "PAUSED"
        ? "A paused final qualification job already exists for this campaign. Resume or cancel it before starting a new run."
        : "A final qualification job is already pending or running for this campaign."
    );
  }

  const ctx = await resolveFinalQualificationContext(campaignId);

  if (!ctx.importJob) {
    throw new QualificationPrerequisiteError(
      "Import and preprocess a lead CSV before running final qualification."
    );
  }

  if (ctx.consistencyError) {
    throw new QualificationPrerequisiteError(ctx.consistencyError);
  }

  if (!ctx.companyJob) {
    throw new QualificationPrerequisiteError(
      "Complete Company Fit qualification before running final qualification."
    );
  }

  if (!ctx.titleJob) {
    throw new QualificationPrerequisiteError(
      "Complete Title Fit qualification before running final qualification."
    );
  }

  if (!ctx.postFitJob) {
    throw new QualificationPrerequisiteError(
      "Complete Post-Fit Validation & Cleaning before running final qualification."
    );
  }

  if (ctx.strictEligibleCount === 0) {
    throw new QualificationPrerequisiteError(
      "No leads satisfy all Company Fit, Title Fit, and Post-Fit Validation pass criteria."
    );
  }

  const importJob = ctx.importJob;
  const companyJob = ctx.companyJob;
  const titleJob = ctx.titleJob;
  const postFitJob = ctx.postFitJob;

  // Paginated cursor collection in bounded chunks to freeze verified candidates safely
  const candidates: VerifiedUpstreamCandidate[] = [];
  const PAGE_LIMIT = 250;
  let lastSequence = 0;

  while (true) {
    const batch = await db.postFitValidation.findMany({
      where: {
        jobId: postFitJob.id,
        campaignId,
        status: "COMPLETED",
        overallStatus: "PASSED",
        sequenceNumber: { gt: lastSequence },
      },
      orderBy: { sequenceNumber: "asc" },
      take: PAGE_LIMIT,
      include: {
        lead: {
          select: {
            id: true,
            campaignId: true,
            importJobId: true,
            preprocessingStatus: true,
            email: true,
          },
        },
        companyQualification: {
          select: {
            id: true,
            campaignId: true,
            jobId: true,
            status: true,
            fitStatus: true,
            score: true,
            reasoningSummary: true,
          },
        },
        titleQualification: {
          select: {
            id: true,
            campaignId: true,
            jobId: true,
            status: true,
            classification: true,
            originalJobTitle: true,
            evaluatedTitle: true,
            matchedDecisionMakerCategory: true,
            reasoningSummary: true,
          },
        },
      },
    });

    if (batch.length === 0) break;
    lastSequence = batch[batch.length - 1]!.sequenceNumber;

    for (const row of batch) {
      if (
        !isCandidateStrictlyQualified({
          campaignId,
          importJobId: importJob.id,
          companyJobId: companyJob.id,
          titleJobId: titleJob.id,
          postFitJobId: postFitJob.id,
          row,
        })
      ) {
        continue;
      }

      candidates.push({
        leadId: row.leadId,
        companyQualificationId: row.companyQualificationId,
        titleQualificationId: row.titleQualificationId,
        postFitValidationId: row.id,
        originalPersonName: row.originalPersonName,
        cleanedPersonName: row.cleanedPersonName,
        originalJobTitle: row.titleQualification.originalJobTitle,
        evaluatedJobTitle: row.titleQualification.evaluatedTitle,
        originalCompanyName: row.originalCompanyName,
        cleanedCompanyName: row.cleanedCompanyName,
        email: row.originalEmail || row.lead.email || "",
        emailDomain: row.emailDomain,
        companyDomain: row.normalizedCompanyDomain ?? row.originalCompanyDomain,
        companyFitStatus: row.companyQualification.fitStatus as CompanyFitStatus,
        companyFitScore: row.companyQualification.score,
        companyFitReasoning: row.companyQualification.reasoningSummary,
        titleFitClassification: row.titleQualification.classification as TitleFitClassification,
        matchedDecisionMakerCategory: row.titleQualification.matchedDecisionMakerCategory,
        titleFitReasoning: row.titleQualification.reasoningSummary,
        personalEmailResult: row.personalEmailResult as PersonalEmailCheckResult,
        domainMatchResult: row.domainMatchResult as DomainMatchCheckResult,
        domainMatchExplanation: row.domainMatchExplanation,
        postFitOverallStatus: row.overallStatus as PostFitOverallStatus,
        auditMetadata: {
          importJobId: importJob.id,
          companyQualificationJobId: companyJob.id,
          titleQualificationJobId: titleJob.id,
          postFitValidationJobId: postFitJob.id,
          companyPromptVersionId: companyJob.promptVersion.id,
          companyPromptVersionNumber: companyJob.promptVersion.version,
          titlePromptVersionId: titleJob.promptVersion.id,
          titlePromptVersionNumber: titleJob.promptVersion.version,
          checkDetails: row.checkDetails ?? null,
        },
      });
    }

    if (batch.length < PAGE_LIMIT) break;
  }

  if (candidates.length === 0) {
    throw new QualificationPrerequisiteError(
      "No leads passed every strict Company Fit, Title Fit, and Post-Fit Validation criterion."
    );
  }

  const batchSize = options?.batchSize ?? FINAL_QUALIFICATION_CONFIG.batchSize;
  const excludedCount = Math.max(0, importJob.totalRows - candidates.length);
  const frozenFunnel: FinalFunnelSummary = {
    ...ctx.liveFunnel,
    totalEligibleForFinal: candidates.length,
    finalExcludedLeads: excludedCount,
    isFrozenSnapshot: true,
  };

  const createdJob = await db.$transaction(async (tx) => {
    const job = await tx.finalQualificationJob.create({
      data: {
        campaignId,
        importJobId: importJob.id,
        companyQualificationJobId: companyJob.id,
        titleQualificationJobId: titleJob.id,
        postFitValidationJobId: postFitJob.id,
        icpAnalysisId: companyJob.icpAnalysisId,
        companyPromptVersionId: companyJob.promptVersion.id,
        companyPromptVersionNumber: companyJob.promptVersion.version,
        companyPromptName: companyJob.promptVersion.name,
        titlePromptVersionId: titleJob.promptVersion.id,
        titlePromptVersionNumber: titleJob.promptVersion.version,
        titlePromptName: titleJob.promptVersion.name,
        funnelSnapshot: frozenFunnel as unknown as Prisma.InputJsonValue,
        status: "PENDING",
        totalEligibleLeads: candidates.length,
        excludedCount,
        batchSize,
        pauseRequested: false,
        cancelRequested: false,
      },
    });

    const INSERT_CHUNK = 500;
    for (let offset = 0; offset < candidates.length; offset += INSERT_CHUNK) {
      const slice = candidates.slice(offset, offset + INSERT_CHUNK);
      await tx.finalQualifiedLead.createMany({
        data: slice.map((c, idx) => ({
          campaignId,
          jobId: job.id,
          importJobId: importJob.id,
          leadId: c.leadId,
          companyQualificationId: c.companyQualificationId,
          titleQualificationId: c.titleQualificationId,
          postFitValidationId: c.postFitValidationId,
          sequenceNumber: offset + idx + 1,
          status: "PENDING",
          originalPersonName: c.originalPersonName,
          cleanedPersonName: c.cleanedPersonName,
          originalJobTitle: c.originalJobTitle,
          evaluatedJobTitle: c.evaluatedJobTitle,
          originalCompanyName: c.originalCompanyName,
          cleanedCompanyName: c.cleanedCompanyName,
          email: c.email,
          emailDomain: c.emailDomain,
          companyDomain: c.companyDomain,
          companyFitStatus: c.companyFitStatus,
          companyFitScore: c.companyFitScore,
          companyFitReasoning: c.companyFitReasoning,
          titleFitClassification: c.titleFitClassification,
          matchedDecisionMakerCategory: c.matchedDecisionMakerCategory,
          titleFitReasoning: c.titleFitReasoning,
          personalEmailResult: c.personalEmailResult,
          domainMatchResult: c.domainMatchResult,
          domainMatchExplanation: c.domainMatchExplanation,
          postFitOverallStatus: c.postFitOverallStatus,
          companyPromptVersionId: companyJob.promptVersion.id,
          companyPromptVersionNumber: companyJob.promptVersion.version,
          companyPromptName: companyJob.promptVersion.name,
          titlePromptVersionId: titleJob.promptVersion.id,
          titlePromptVersionNumber: titleJob.promptVersion.version,
          titlePromptName: titleJob.promptVersion.name,
          auditMetadata: c.auditMetadata as Prisma.InputJsonValue,
        })),
      });
    }

    return job;
  });

  return getFinalQualificationStatus(campaignId, workspaceId, createdJob.id);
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

export async function processFinalQualificationChunk(params: {
  campaignId: string;
  workspaceId: string;
  jobId?: string;
  batchSize?: number;
  verifyItemHook?: (leadId: string) => void;
}): Promise<FinalQualificationStatusData> {
  await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const job = await db.finalQualificationJob.findFirst({
    where: {
      campaignId: params.campaignId,
      ...(params.jobId ? { id: params.jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No final qualification job found for this campaign.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED" ||
    job.status === "FAILED"
  ) {
    return getFinalQualificationStatus(params.campaignId, params.workspaceId, job.id);
  }

  const now = new Date();
  const hasLiveLock = Boolean(job.activeLockId && job.lockExpiresAt && job.lockExpiresAt > now);

  if (job.cancelRequested) {
    if (!hasLiveLock) {
      await db.finalQualificationJob.updateMany({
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
    return getFinalQualificationStatus(params.campaignId, params.workspaceId, job.id);
  }

  if (job.status === "PAUSED" || job.pauseRequested) {
    if (job.status !== "PAUSED" && !hasLiveLock) {
      await db.finalQualificationJob.updateMany({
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
    return getFinalQualificationStatus(params.campaignId, params.workspaceId, job.id);
  }

  const lockId = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + FINAL_QUALIFICATION_CONFIG.lockLeaseMs);

  const lockResult = await db.finalQualificationJob.updateMany({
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
    const refreshed = await db.finalQualificationJob.findUnique({ where: { id: job.id } });
    if (
      refreshed &&
      (refreshed.status === "PAUSED" ||
        refreshed.pauseRequested ||
        refreshed.cancelRequested ||
        refreshed.status === "CANCELLED" ||
        refreshed.status === "COMPLETED" ||
        refreshed.status === "COMPLETED_WITH_ERRORS")
    ) {
      return getFinalQualificationStatus(params.campaignId, params.workspaceId, job.id);
    }
    throw new QualificationJobConflictError(
      "Another final qualification chunk is currently processing for this job."
    );
  }

  let leaseLost = false;

  try {
    const chunkSize = params.batchSize ?? job.batchSize;

    // Crash recovery: reclaim orphaned PROCESSING records cleanly
    await db.finalQualifiedLead.updateMany({
      where: { jobId: job.id, status: "PROCESSING" },
      data: { status: "PENDING" },
    });

    const pendingItems = await db.finalQualifiedLead.findMany({
      where: { jobId: job.id, status: "PENDING" },
      orderBy: { sequenceNumber: "asc" },
      take: chunkSize,
      include: {
        lead: {
          select: {
            id: true,
            campaignId: true,
            importJobId: true,
            preprocessingStatus: true,
          },
        },
        companyQualification: {
          select: {
            id: true,
            campaignId: true,
            jobId: true,
            status: true,
            fitStatus: true,
          },
        },
        titleQualification: {
          select: {
            id: true,
            campaignId: true,
            jobId: true,
            status: true,
            classification: true,
          },
        },
        postFitValidation: {
          select: {
            id: true,
            campaignId: true,
            jobId: true,
            status: true,
            overallStatus: true,
            personalEmailResult: true,
            domainMatchResult: true,
          },
        },
      },
    });

    if (pendingItems.length > 0) {
      await db.finalQualifiedLead.updateMany({
        where: { id: { in: pendingItems.map((i) => i.id) }, status: "PENDING" },
        data: { status: "PROCESSING" },
      });

      await runWithConcurrency(
        pendingItems,
        FINAL_QUALIFICATION_CONFIG.concurrency,
        async (item) => {
          const liveState = await db.finalQualificationJob.findUnique({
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
            await db.finalQualifiedLead.updateMany({
              where: { id: { in: [item.id] }, status: "PROCESSING" },
              data: { status: "PENDING" },
            });
            return;
          }

          try {
            params.verifyItemHook?.(item.leadId);

            // Re-verify all 6 strict conditions deterministically before committing QUALIFIED
            const stillValid = isCandidateStrictlyQualified({
              campaignId: job.campaignId,
              importJobId: job.importJobId,
              companyJobId: job.companyQualificationJobId,
              titleJobId: job.titleQualificationJobId,
              postFitJobId: job.postFitValidationJobId,
              row: {
                id: item.postFitValidation.id,
                campaignId: item.postFitValidation.campaignId,
                jobId: item.postFitValidation.jobId,
                status: item.postFitValidation.status,
                overallStatus: item.postFitValidation.overallStatus,
                personalEmailResult: item.postFitValidation.personalEmailResult,
                domainMatchResult: item.postFitValidation.domainMatchResult,
                lead: item.lead,
                companyQualification: item.companyQualification,
                titleQualification: item.titleQualification,
              },
            });

            if (!stillValid) {
              throw Object.assign(
                new Error("Upstream qualification or validation invariant no longer satisfied."),
                { code: "UPSTREAM_INVARIANT_FAILED" }
              );
            }

            const committed = await db.$transaction(async (tx) => {
              const checkNow = new Date();
              const renewed = await tx.finalQualificationJob.updateMany({
                where: { id: job.id, activeLockId: lockId },
                data: {
                  lockExpiresAt: new Date(
                    checkNow.getTime() + FINAL_QUALIFICATION_CONFIG.lockLeaseMs
                  ),
                },
              });

              const postCheck = await tx.finalQualificationJob.findUnique({
                where: { id: job.id },
                select: { activeLockId: true },
              });

              if (renewed.count !== 1 || postCheck?.activeLockId !== lockId) {
                return false;
              }

              const updatedItem = await tx.finalQualifiedLead.updateMany({
                where: { id: { in: [item.id] }, status: "PROCESSING" },
                data: {
                  status: "COMPLETED",
                  decision: "QUALIFIED",
                  qualifiedAt: checkNow,
                  errorCode: null,
                  errorMessage: null,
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
                : "FINALIZATION_ERROR";
            const errorMessage =
              err instanceof Error ? err.message : "Final qualification check failed unexpectedly.";

            const committed = await db.$transaction(async (tx) => {
              const checkNow = new Date();
              const renewed = await tx.finalQualificationJob.updateMany({
                where: { id: job.id, activeLockId: lockId },
                data: {
                  lockExpiresAt: new Date(
                    checkNow.getTime() + FINAL_QUALIFICATION_CONFIG.lockLeaseMs
                  ),
                },
              });

              if (renewed.count !== 1) return false;

              const updatedItem = await tx.finalQualifiedLead.updateMany({
                where: { id: { in: [item.id] }, status: "PROCESSING" },
                data: {
                  status: "FAILED",
                  decision: null,
                  errorCode,
                  errorMessage,
                  retryCount: item.retryCount + 1,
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
        "Worker lease was lost before final qualification batch could commit; stale writes prevented."
      );
    }

    const committedChunk = await db.$transaction(async (tx) => {
      const [latestJobState, allOrderedItems] = await Promise.all([
        tx.finalQualificationJob.findUnique({
          where: { id: job.id },
          select: {
            activeLockId: true,
            cancelRequested: true,
            pauseRequested: true,
            currentBatch: true,
          },
        }),
        tx.finalQualifiedLead.findMany({
          where: { jobId: job.id },
          orderBy: { sequenceNumber: "asc" },
          select: { sequenceNumber: true, status: true, decision: true },
        }),
      ]);

      if (!latestJobState || latestJobState.activeLockId !== lockId) {
        return false;
      }

      let qualifiedCount = 0;
      let failedCount = 0;
      let pendingRemaining = 0;

      for (const row of allOrderedItems) {
        if (row.status === "COMPLETED" && row.decision === "QUALIFIED") {
          qualifiedCount += 1;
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

      const processedLeads = qualifiedCount + failedCount;
      const cancelRequested = Boolean(latestJobState.cancelRequested);
      const pauseRequested = Boolean(latestJobState.pauseRequested);
      const nextBatch = latestJobState.currentBatch + (pendingItems.length > 0 ? 1 : 0);

      let nextStatus: FinalQualificationJobStatus = "RUNNING";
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

      const updated = await tx.finalQualificationJob.updateMany({
        where: { id: job.id, activeLockId: lockId },
        data: {
          status: nextStatus,
          pauseRequested: nextPauseRequested,
          processedLeads,
          qualifiedCount,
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
        "Worker lease expired before final qualification checkpoint could commit."
      );
    }

    return getFinalQualificationStatus(params.campaignId, params.workspaceId, job.id);
  } finally {
    await db.finalQualificationJob.updateMany({
      where: { id: job.id, activeLockId: lockId },
      data: { activeLockId: null, lockExpiresAt: null },
    });
  }
}

export async function pauseFinalQualificationJob(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<FinalQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.finalQualificationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No final qualification job found to pause.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED" ||
    job.status === "FAILED"
  ) {
    throw new QualificationJobConflictError(
      "Completed or cancelled final qualification jobs cannot be paused."
    );
  }

  if (job.status === "PAUSED" && job.pauseRequested) {
    return getFinalQualificationStatus(campaignId, workspaceId, job.id);
  }

  const now = new Date();
  const immediatePause = await db.finalQualificationJob.updateMany({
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
    await db.finalQualificationJob.updateMany({
      where: { id: job.id, status: { in: ["PENDING", "RUNNING"] } },
      data: { pauseRequested: true },
    });
  }

  return getFinalQualificationStatus(campaignId, workspaceId, job.id);
}

export async function resumeFinalQualificationJob(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<FinalQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.finalQualificationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No final qualification job found to resume.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED" ||
    job.status === "FAILED" ||
    job.cancelRequested
  ) {
    throw new QualificationJobConflictError(
      "Cancelled, failed, or already completed final qualification jobs cannot be resumed."
    );
  }

  const now = new Date();
  const resumed = await db.$transaction(async (tx) => {
    const updated = await tx.finalQualificationJob.updateMany({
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

    await tx.finalQualifiedLead.updateMany({
      where: { jobId: job.id, status: "PROCESSING" },
      data: { status: "PENDING" },
    });

    return true;
  });

  if (!resumed) {
    throw new QualificationJobConflictError(
      "Cannot resume while an active final qualification chunk is still running."
    );
  }

  return getFinalQualificationStatus(campaignId, workspaceId, job.id);
}

export async function retryFailedFinalQualifications(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<FinalQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.finalQualificationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No final qualification job found to retry.");
  }

  if (job.status === "CANCELLED" || job.cancelRequested) {
    throw new QualificationJobConflictError(
      "Cancelled final qualification jobs cannot be retried."
    );
  }

  const now = new Date();
  if (job.activeLockId && job.lockExpiresAt && job.lockExpiresAt > now) {
    throw new QualificationJobConflictError(
      "Cannot retry while an active final qualification chunk is currently running."
    );
  }

  await db.$transaction(async (tx) => {
    const lockFree = await tx.finalQualificationJob.updateMany({
      where: {
        id: job.id,
        cancelRequested: false,
        OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
      },
      data: { activeLockId: null, lockExpiresAt: null },
    });

    if (lockFree.count !== 1) {
      throw new QualificationJobConflictError(
        "Cannot retry while an active final qualification chunk is currently running."
      );
    }

    const failedCount = await tx.finalQualifiedLead.count({
      where: { jobId: job.id, status: "FAILED" },
    });

    if (failedCount === 0) {
      throw new QualificationJobConflictError(
        "There are no failed final qualification records to retry."
      );
    }

    await tx.finalQualifiedLead.updateMany({
      where: { jobId: job.id, status: "FAILED" },
      data: { status: "PENDING", errorCode: null, errorMessage: null },
    });

    await tx.finalQualifiedLead.updateMany({
      where: { jobId: job.id, status: "PROCESSING" },
      data: { status: "PENDING" },
    });

    const qualifiedCount = await tx.finalQualifiedLead.count({
      where: { jobId: job.id, status: "COMPLETED", decision: "QUALIFIED" },
    });

    await tx.finalQualificationJob.update({
      where: { id: job.id },
      data: {
        status: "PENDING",
        processedLeads: qualifiedCount,
        qualifiedCount,
        failedCount: 0,
        pauseRequested: false,
        cancelRequested: false,
        errorSummary: null,
        completedAt: null,
      },
    });
  });

  return getFinalQualificationStatus(campaignId, workspaceId, job.id);
}

export async function cancelFinalQualificationJob(
  campaignId: string,
  workspaceId: string,
  jobId?: string
): Promise<FinalQualificationStatusData> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const job = await db.finalQualificationJob.findFirst({
    where: {
      campaignId,
      ...(jobId ? { id: jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  if (!job) {
    throw new QualificationNotFoundError("No final qualification job found to cancel.");
  }

  if (
    job.status === "COMPLETED" ||
    job.status === "COMPLETED_WITH_ERRORS" ||
    job.status === "CANCELLED"
  ) {
    throw new QualificationJobConflictError(
      "Completed or already cancelled final qualification jobs cannot be cancelled."
    );
  }

  const now = new Date();
  const immediateCancel = await db.finalQualificationJob.updateMany({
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
    await db.finalQualificationJob.update({
      where: { id: job.id },
      data: { cancelRequested: true, pauseRequested: false },
    });
  }

  return getFinalQualificationStatus(campaignId, workspaceId, job.id);
}

export async function listFinalQualifiedLeads(params: {
  campaignId: string;
  workspaceId: string;
  jobId?: string;
  filter: "ALL" | "STRONG_FIT" | "POTENTIAL_FIT" | "FAILED";
  search?: string;
  page: number;
  pageSize: number;
}) {
  await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const targetJob = await db.finalQualificationJob.findFirst({
    where: {
      campaignId: params.campaignId,
      ...(params.jobId ? { id: params.jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  if (params.jobId && !targetJob) {
    throw new QualificationNotFoundError("Final qualification job not found for this campaign.");
  }

  if (!targetJob) {
    return {
      items: [] as FinalQualifiedLeadSummary[],
      pagination: {
        page: params.page,
        pageSize: params.pageSize,
        total: 0,
        totalPages: 1,
      },
    };
  }

  const filterWhere: Prisma.FinalQualifiedLeadWhereInput =
    params.filter === "FAILED"
      ? { status: "FAILED" }
      : params.filter === "STRONG_FIT" || params.filter === "POTENTIAL_FIT"
        ? { status: "COMPLETED", decision: "QUALIFIED", companyFitStatus: params.filter }
        : { status: "COMPLETED", decision: "QUALIFIED" };

  const where: Prisma.FinalQualifiedLeadWhereInput = {
    jobId: targetJob.id,
    campaignId: params.campaignId,
    ...filterWhere,
    ...(params.search
      ? {
          OR: [
            { cleanedPersonName: { contains: params.search, mode: "insensitive" } },
            { originalPersonName: { contains: params.search, mode: "insensitive" } },
            { evaluatedJobTitle: { contains: params.search, mode: "insensitive" } },
            { cleanedCompanyName: { contains: params.search, mode: "insensitive" } },
            { originalCompanyName: { contains: params.search, mode: "insensitive" } },
            { email: { contains: params.search, mode: "insensitive" } },
            { matchedDecisionMakerCategory: { contains: params.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    db.finalQualifiedLead.count({ where }),
    db.finalQualifiedLead.findMany({
      where,
      orderBy: [{ sequenceNumber: "asc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
  ]);

  const items: FinalQualifiedLeadSummary[] = rows.map((row) => ({
    id: row.id,
    jobId: row.jobId,
    leadId: row.leadId,
    sequenceNumber: row.sequenceNumber,
    status: row.status,
    decision: row.decision,
    originalPersonName: row.originalPersonName,
    cleanedPersonName: row.cleanedPersonName,
    originalJobTitle: row.originalJobTitle,
    evaluatedJobTitle: row.evaluatedJobTitle,
    originalCompanyName: row.originalCompanyName,
    cleanedCompanyName: row.cleanedCompanyName,
    email: row.email,
    emailDomain: row.emailDomain,
    companyDomain: row.companyDomain,
    companyFitStatus: row.companyFitStatus,
    companyFitScore: row.companyFitScore,
    titleFitClassification: row.titleFitClassification,
    matchedDecisionMakerCategory: row.matchedDecisionMakerCategory,
    personalEmailResult: row.personalEmailResult,
    domainMatchResult: row.domainMatchResult,
    postFitOverallStatus: row.postFitOverallStatus,
    companyPromptVersionNumber: row.companyPromptVersionNumber,
    titlePromptVersionNumber: row.titlePromptVersionNumber,
    qualifiedAt: row.qualifiedAt?.toISOString() ?? null,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    retryCount: row.retryCount,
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

export async function getFinalQualifiedLeadDetail(
  campaignId: string,
  workspaceId: string,
  resultId: string
): Promise<FinalQualifiedLeadDetail> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const row = await db.finalQualifiedLead.findFirst({
    where: { id: resultId, campaignId },
  });

  if (!row) {
    throw new QualificationNotFoundError("Final qualified lead record not found.");
  }

  return {
    id: row.id,
    jobId: row.jobId,
    importJobId: row.importJobId,
    leadId: row.leadId,
    companyQualificationId: row.companyQualificationId,
    titleQualificationId: row.titleQualificationId,
    postFitValidationId: row.postFitValidationId,
    sequenceNumber: row.sequenceNumber,
    status: row.status,
    decision: row.decision,
    originalPersonName: row.originalPersonName,
    cleanedPersonName: row.cleanedPersonName,
    originalJobTitle: row.originalJobTitle,
    evaluatedJobTitle: row.evaluatedJobTitle,
    originalCompanyName: row.originalCompanyName,
    cleanedCompanyName: row.cleanedCompanyName,
    email: row.email,
    emailDomain: row.emailDomain,
    companyDomain: row.companyDomain,
    companyFitStatus: row.companyFitStatus,
    companyFitScore: row.companyFitScore,
    companyFitReasoning: row.companyFitReasoning,
    titleFitClassification: row.titleFitClassification,
    matchedDecisionMakerCategory: row.matchedDecisionMakerCategory,
    titleFitReasoning: row.titleFitReasoning,
    personalEmailResult: row.personalEmailResult,
    domainMatchResult: row.domainMatchResult,
    domainMatchExplanation: row.domainMatchExplanation,
    postFitOverallStatus: row.postFitOverallStatus,
    companyPromptVersionId: row.companyPromptVersionId,
    companyPromptVersionNumber: row.companyPromptVersionNumber,
    companyPromptName: row.companyPromptName,
    titlePromptVersionId: row.titlePromptVersionId,
    titlePromptVersionNumber: row.titlePromptVersionNumber,
    titlePromptName: row.titlePromptName,
    auditMetadata: row.auditMetadata,
    qualifiedAt: row.qualifiedAt?.toISOString() ?? null,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    retryCount: row.retryCount,
  };
}

export async function exportFinalQualifiedLeadsCsvStream(params: {
  campaignId: string;
  workspaceId: string;
  jobId?: string;
  batchSize?: number;
}): Promise<{ filename: string; stream: ReadableStream<Uint8Array> }> {
  const campaign = await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const job = await db.finalQualificationJob.findFirst({
    where: {
      campaignId: params.campaignId,
      ...(params.jobId ? { id: params.jobId } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      completedAt: true,
    },
  });

  if (!job) {
    throw new QualificationNotFoundError(
      "No final qualification run found to export for this campaign."
    );
  }

  if (job.status !== "COMPLETED") {
    throw new QualificationJobConflictError(
      `Only COMPLETED final qualification runs can be exported (current status: ${job.status}).`
    );
  }

  const chunkLimit = params.batchSize ?? FINAL_QUALIFICATION_CONFIG.exportChunkSize;
  const filename = buildCsvExportFilename({
    campaignName: campaign.name,
    jobId: job.id,
    exportedAt: job.completedAt ?? new Date(),
  });

  const stream = createPaginatedCsvStream({
    async fetchNextBatch(afterSequenceNumber) {
      const rows = await db.finalQualifiedLead.findMany({
        where: {
          jobId: job.id,
          campaignId: params.campaignId,
          status: "COMPLETED",
          decision: "QUALIFIED",
          sequenceNumber: { gt: afterSequenceNumber },
        },
        orderBy: { sequenceNumber: "asc" },
        take: chunkLimit,
      });

      return rows.map((row) => ({
        sequenceNumber: row.sequenceNumber,
        row: {
          leadId: row.leadId,
          cleanedPersonName: row.cleanedPersonName,
          originalPersonName: row.originalPersonName,
          evaluatedJobTitle: row.evaluatedJobTitle,
          cleanedCompanyName: row.cleanedCompanyName,
          originalCompanyName: row.originalCompanyName,
          email: row.email,
          companyDomain: row.companyDomain,
          companyFitStatus: row.companyFitStatus,
          companyFitScore: row.companyFitScore,
          titleFitClassification: row.titleFitClassification,
          matchedDecisionMakerCategory: row.matchedDecisionMakerCategory,
          personalEmailResult: row.personalEmailResult,
          domainMatchResult: row.domainMatchResult,
          companyPromptVersionNumber: row.companyPromptVersionNumber,
          titlePromptVersionNumber: row.titlePromptVersionNumber,
          qualifiedAt: row.qualifiedAt,
        },
      }));
    },
    serializeRow: formatQualifiedLeadCsvRow,
  });

  return { filename, stream };
}
