import type { Prisma } from "@/lib/generated/prisma/client";
import { APP_CONFIG } from "@/lib/config";
import { getDb } from "@/lib/db";
import type { CreateCampaignInput } from "@/features/campaigns/schemas/campaign-schemas";
import type {
  CampaignStatus,
  IcpExtractionStatus,
  ImportJobStatus,
  LeadPreprocessingStatus,
} from "@/types";

export class CampaignNotFoundError extends Error {
  constructor(message = "Campaign not found.") {
    super(message);
    this.name = "CampaignNotFoundError";
  }
}

export class LeadNotFoundError extends Error {
  constructor(message = "Lead record not found.") {
    super(message);
    this.name = "LeadNotFoundError";
  }
}

export interface CampaignListItem {
  id: string;
  name: string;
  description: string | null;
  status: CampaignStatus;
  createdAt: string;
  updatedAt: string;
  latestImport: {
    id: string;
    status: ImportJobStatus;
    totalRows: number;
    remainingRows: number;
    failedRows: number;
    updatedAt: string;
  } | null;
  icpStatus: IcpExtractionStatus | null;
  totalLeadsCount: number;
  validLeadsCount: number;
}

export interface CampaignDetailData {
  id: string;
  name: string;
  description: string | null;
  status: CampaignStatus;
  createdAt: string;
  updatedAt: string;
  activeCsvFile: {
    id: string;
    originalFileName: string;
    fileSize: number;
    mimeType: string;
    storageProvider: string;
    uploadStatus: string;
    createdAt: string;
  } | null;
  activeIcpFile: {
    id: string;
    originalFileName: string;
    fileSize: number;
    mimeType: string;
    storageProvider: string;
    uploadStatus: string;
    createdAt: string;
    extraction: {
      id: string;
      status: IcpExtractionStatus;
      pageCount: number | null;
      characterCount: number;
      extractedTextPreview: string | null;
      errorMessage: string | null;
      extractedAt: string | null;
    } | null;
  } | null;
  latestImportJob: {
    id: string;
    status: ImportJobStatus;
    totalRows: number;
    processedRows: number;
    acceptedRows: number;
    failedRows: number;
    blankEmailCount: number;
    malformedEmailCount: number;
    duplicateEmailCount: number;
    remainingRows: number;
    batchSize: number;
    currentBatch: number;
    lastCompletedCheckpoint: number;
    detectedHeaders: string[];
    errorSummary: string | null;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
    rowErrorsCount: number;
    recentRowErrors: Array<{
      id: string;
      sourceRowNumber: number;
      errorCode: string;
      errorMessage: string;
    }>;
  } | null;
}

export async function createCampaignRecord(
  workspaceId: string,
  input: CreateCampaignInput
): Promise<CampaignListItem> {
  const db = getDb();
  const created = await db.campaign.create({
    data: {
      workspaceId,
      name: input.name,
      description: input.description ?? null,
      status: "DRAFT",
    },
  });

  return {
    id: created.id,
    name: created.name,
    description: created.description,
    status: created.status,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
    latestImport: null,
    icpStatus: null,
    totalLeadsCount: 0,
    validLeadsCount: 0,
  };
}

export async function listCampaignRecords(workspaceId: string): Promise<CampaignListItem[]> {
  const db = getDb();
  const campaigns = await db.campaign.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    include: {
      importJobs: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      icpDocuments: {
        where: { file: { isActive: true } },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  const latestJobIds = campaigns
    .map((c) => c.importJobs[0]?.id)
    .filter((id): id is string => Boolean(id));

  const leadCounts =
    latestJobIds.length > 0
      ? await db.lead.groupBy({
          by: ["campaignId", "preprocessingStatus"],
          where: {
            importJobId: { in: latestJobIds },
          },
          _count: { _all: true },
        })
      : [];

  const countsByCampaign = new Map<string, { total: number; valid: number }>();
  for (const row of leadCounts) {
    const current = countsByCampaign.get(row.campaignId) ?? { total: 0, valid: 0 };
    current.total += row._count._all;
    if (row.preprocessingStatus === "VALID") {
      current.valid += row._count._all;
    }
    countsByCampaign.set(row.campaignId, current);
  }

  return campaigns.map((campaign) => {
    const latest = campaign.importJobs[0] ?? null;
    const latestIcp = campaign.icpDocuments[0] ?? null;
    const counts = countsByCampaign.get(campaign.id) ?? { total: 0, valid: 0 };

    return {
      id: campaign.id,
      name: campaign.name,
      description: campaign.description,
      status: campaign.status,
      createdAt: campaign.createdAt.toISOString(),
      updatedAt: campaign.updatedAt.toISOString(),
      latestImport: latest
        ? {
            id: latest.id,
            status: latest.status,
            totalRows: latest.totalRows,
            remainingRows: latest.remainingRows,
            failedRows: latest.failedRows,
            updatedAt: latest.updatedAt.toISOString(),
          }
        : null,
      icpStatus: latestIcp?.extractionStatus ?? null,
      totalLeadsCount: counts.total,
      validLeadsCount: counts.valid,
    };
  });
}

export async function requireCampaignForWorkspace(campaignId: string, workspaceId: string) {
  const db = getDb();
  const campaign = await db.campaign.findFirst({
    where: { id: campaignId, workspaceId },
  });
  if (!campaign) {
    throw new CampaignNotFoundError();
  }
  return campaign;
}

export async function getCampaignDetailRecord(
  campaignId: string,
  workspaceId: string
): Promise<CampaignDetailData> {
  const db = getDb();
  const campaign = await db.campaign.findFirst({
    where: { id: campaignId, workspaceId },
    include: {
      files: {
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
        include: {
          icpDocument: true,
        },
      },
      importJobs: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          rowErrors: {
            orderBy: { sourceRowNumber: "asc" },
            take: 15,
          },
          _count: {
            select: { rowErrors: true },
          },
        },
      },
    },
  });

  if (!campaign) {
    throw new CampaignNotFoundError();
  }

  const activeCsv = campaign.files.find((f) => f.fileType === "LEADS_CSV") ?? null;
  const activeIcp = campaign.files.find((f) => f.fileType === "ICP_PDF") ?? null;
  const latestImport = campaign.importJobs[0] ?? null;

  return {
    id: campaign.id,
    name: campaign.name,
    description: campaign.description,
    status: campaign.status,
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
    activeCsvFile: activeCsv
      ? {
          id: activeCsv.id,
          originalFileName: activeCsv.originalFileName,
          fileSize: activeCsv.fileSize,
          mimeType: activeCsv.mimeType,
          storageProvider: activeCsv.storageProvider,
          uploadStatus: activeCsv.uploadStatus,
          createdAt: activeCsv.createdAt.toISOString(),
        }
      : null,
    activeIcpFile: activeIcp
      ? {
          id: activeIcp.id,
          originalFileName: activeIcp.originalFileName,
          fileSize: activeIcp.fileSize,
          mimeType: activeIcp.mimeType,
          storageProvider: activeIcp.storageProvider,
          uploadStatus: activeIcp.uploadStatus,
          createdAt: activeIcp.createdAt.toISOString(),
          extraction: activeIcp.icpDocument
            ? {
                id: activeIcp.icpDocument.id,
                status: activeIcp.icpDocument.extractionStatus,
                pageCount: activeIcp.icpDocument.pageCount,
                characterCount: activeIcp.icpDocument.characterCount,
                extractedTextPreview: activeIcp.icpDocument.extractedText
                  ? activeIcp.icpDocument.extractedText.slice(0, 1200)
                  : null,
                errorMessage: activeIcp.icpDocument.errorMessage,
                extractedAt: activeIcp.icpDocument.extractedAt?.toISOString() ?? null,
              }
            : null,
        }
      : null,
    latestImportJob: latestImport
      ? {
          id: latestImport.id,
          status: latestImport.status,
          totalRows: latestImport.totalRows,
          processedRows: latestImport.processedRows,
          acceptedRows: latestImport.acceptedRows,
          failedRows: latestImport.failedRows,
          blankEmailCount: latestImport.blankEmailCount,
          malformedEmailCount: latestImport.malformedEmailCount,
          duplicateEmailCount: latestImport.duplicateEmailCount,
          remainingRows: latestImport.remainingRows,
          batchSize: latestImport.batchSize,
          currentBatch: latestImport.currentBatch,
          lastCompletedCheckpoint: latestImport.lastCompletedCheckpoint,
          detectedHeaders: Array.isArray(latestImport.detectedHeaders)
            ? (latestImport.detectedHeaders as string[])
            : [],
          errorSummary: latestImport.errorSummary,
          startedAt: latestImport.startedAt?.toISOString() ?? null,
          completedAt: latestImport.completedAt?.toISOString() ?? null,
          createdAt: latestImport.createdAt.toISOString(),
          updatedAt: latestImport.updatedAt.toISOString(),
          rowErrorsCount: latestImport._count.rowErrors,
          recentRowErrors: latestImport.rowErrors.map((err) => ({
            id: err.id,
            sourceRowNumber: err.sourceRowNumber,
            errorCode: err.errorCode,
            errorMessage: err.errorMessage,
          })),
        }
      : null,
  };
}

export async function listCampaignLeads(params: {
  campaignId: string;
  workspaceId: string;
  page: number;
  pageSize: number;
  status: "ALL" | LeadPreprocessingStatus;
  search?: string;
}) {
  await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const latestJob = await db.importJob.findFirst({
    where: { campaignId: params.campaignId },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  if (!latestJob) {
    return {
      items: [],
      pagination: {
        page: params.page,
        pageSize: params.pageSize,
        total: 0,
        totalPages: 1,
      },
    };
  }

  const where: Prisma.LeadWhereInput = {
    campaignId: params.campaignId,
    importJobId: latestJob.id,
    ...(params.status !== "ALL" ? { preprocessingStatus: params.status } : {}),
    ...(params.search
      ? {
          OR: [
            { email: { contains: params.search, mode: "insensitive" } },
            { fullName: { contains: params.search, mode: "insensitive" } },
            { companyName: { contains: params.search, mode: "insensitive" } },
            { jobTitle: { contains: params.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    db.lead.count({ where }),
    db.lead.findMany({
      where,
      orderBy: { sourceRowNumber: "asc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      select: {
        id: true,
        sourceRowNumber: true,
        firstName: true,
        lastName: true,
        fullName: true,
        jobTitle: true,
        companyName: true,
        companyDomain: true,
        email: true,
        emailNormalized: true,
        industry: true,
        location: true,
        preprocessingStatus: true,
        rejectionReason: true,
        originalData: true,
      },
    }),
  ]);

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

export interface CampaignLeadDecisionDetail {
  id: string;
  campaignId: string;
  importJobId: string;
  sourceRowNumber: number;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  jobTitle: string | null;
  companyName: string | null;
  companyDomain: string | null;
  email: string | null;
  emailNormalized: string | null;
  industry: string | null;
  location: string | null;
  preprocessingStatus: LeadPreprocessingStatus;
  rejectionReason: string | null;
  originalData: Record<string, string>;
  companyFit: {
    id: string;
    jobId: string;
    status: string;
    fitStatus: string | null;
    score: number | null;
    confidence: string | null;
    verdict: string | null;
    reasoningSummary: string | null;
    keySignal: string | null;
    evaluatedAt: string | null;
    errorCode: string | null;
    errorMessage: string | null;
  } | null;
  titleFit: {
    id: string;
    jobId: string;
    status: string;
    classification: string | null;
    matchedDecisionMakerCategory: string | null;
    reasoningSummary: string | null;
    evaluatedJobTitle: string;
    reusedFromId: string | null;
    evaluatedAt: string | null;
    errorCode: string | null;
    errorMessage: string | null;
  } | null;
  postFitValidation: {
    id: string;
    jobId: string;
    status: string;
    overallStatus: string | null;
    rejectionReason: string | null;
    personalEmailResult: string | null;
    domainMatchResult: string | null;
    emailDomain: string | null;
    normalizedCompanyDomain: string | null;
    domainMatchExplanation: string | null;
    originalPersonName: string | null;
    cleanedPersonName: string | null;
    personNameCleanNotes: string | null;
    originalCompanyName: string | null;
    cleanedCompanyName: string | null;
    companyNameCleanNotes: string | null;
    validatedAt: string | null;
    errorCode: string | null;
    errorMessage: string | null;
  } | null;
  finalQualification: {
    id: string;
    jobId: string;
    status: string;
    decision: string | null;
    cleanedPersonName: string | null;
    cleanedCompanyName: string | null;
    companyPromptName: string;
    companyPromptVersionNumber: number;
    titlePromptName: string;
    titlePromptVersionNumber: number;
    qualifiedAt: string | null;
    errorCode: string | null;
    errorMessage: string | null;
  } | null;
}

/**
 * Loads the complete persisted qualification audit trail for a single lead
 * without inferring or fabricating missing stage outcomes.
 */
export async function getCampaignLeadDecisionDetail(params: {
  campaignId: string;
  workspaceId: string;
  leadId: string;
}): Promise<CampaignLeadDecisionDetail> {
  await requireCampaignForWorkspace(params.campaignId, params.workspaceId);
  const db = getDb();

  const lead = await db.lead.findFirst({
    where: { id: params.leadId, campaignId: params.campaignId },
    include: {
      companyIdentity: {
        include: {
          qualifications: {
            where: { campaignId: params.campaignId },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      },
      titleQuals: {
        where: { campaignId: params.campaignId },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      postFitVals: {
        where: { campaignId: params.campaignId },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      finalQualLeads: {
        where: { campaignId: params.campaignId },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!lead) {
    throw new LeadNotFoundError();
  }

  const companyQual = lead.companyIdentity?.qualifications[0] ?? null;
  const titleQual = lead.titleQuals[0] ?? null;
  const postFit = lead.postFitVals[0] ?? null;
  const finalQual = lead.finalQualLeads[0] ?? null;

  return {
    id: lead.id,
    campaignId: lead.campaignId,
    importJobId: lead.importJobId,
    sourceRowNumber: lead.sourceRowNumber,
    firstName: lead.firstName,
    lastName: lead.lastName,
    fullName: lead.fullName,
    jobTitle: lead.jobTitle,
    companyName: lead.companyName,
    companyDomain: lead.companyDomain,
    email: lead.email,
    emailNormalized: lead.emailNormalized,
    industry: lead.industry,
    location: lead.location,
    preprocessingStatus: lead.preprocessingStatus,
    rejectionReason: lead.rejectionReason,
    originalData:
      lead.originalData &&
      typeof lead.originalData === "object" &&
      !Array.isArray(lead.originalData)
        ? (lead.originalData as Record<string, string>)
        : {},
    companyFit: companyQual
      ? {
          id: companyQual.id,
          jobId: companyQual.jobId,
          status: companyQual.status,
          fitStatus: companyQual.fitStatus,
          score: companyQual.score,
          confidence: companyQual.confidence,
          verdict: companyQual.verdict,
          reasoningSummary: companyQual.reasoningSummary,
          keySignal: companyQual.keySignal,
          evaluatedAt: companyQual.evaluatedAt?.toISOString() ?? null,
          errorCode: companyQual.errorCode,
          errorMessage: companyQual.errorMessage,
        }
      : null,
    titleFit: titleQual
      ? {
          id: titleQual.id,
          jobId: titleQual.jobId,
          status: titleQual.status,
          classification: titleQual.classification,
          matchedDecisionMakerCategory: titleQual.matchedDecisionMakerCategory,
          reasoningSummary: titleQual.reasoningSummary,
          evaluatedJobTitle: titleQual.evaluatedTitle,
          reusedFromId: titleQual.reusedFromId,
          evaluatedAt: titleQual.evaluatedAt?.toISOString() ?? null,
          errorCode: titleQual.errorCode,
          errorMessage: titleQual.errorMessage,
        }
      : null,
    postFitValidation: postFit
      ? {
          id: postFit.id,
          jobId: postFit.jobId,
          status: postFit.status,
          overallStatus: postFit.overallStatus,
          rejectionReason: postFit.rejectionReason,
          personalEmailResult: postFit.personalEmailResult,
          domainMatchResult: postFit.domainMatchResult,
          emailDomain: postFit.emailDomain,
          normalizedCompanyDomain: postFit.normalizedCompanyDomain,
          domainMatchExplanation: postFit.domainMatchExplanation,
          originalPersonName: postFit.originalPersonName,
          cleanedPersonName: postFit.cleanedPersonName,
          personNameCleanNotes: postFit.personNameCleanNotes,
          originalCompanyName: postFit.originalCompanyName,
          cleanedCompanyName: postFit.cleanedCompanyName,
          companyNameCleanNotes: postFit.companyNameCleanNotes,
          validatedAt: postFit.validatedAt?.toISOString() ?? null,
          errorCode: postFit.errorCode,
          errorMessage: postFit.errorMessage,
        }
      : null,
    finalQualification: finalQual
      ? {
          id: finalQual.id,
          jobId: finalQual.jobId,
          status: finalQual.status,
          decision: finalQual.decision,
          cleanedPersonName: finalQual.cleanedPersonName,
          cleanedCompanyName: finalQual.cleanedCompanyName,
          companyPromptName: finalQual.companyPromptName,
          companyPromptVersionNumber: finalQual.companyPromptVersionNumber,
          titlePromptName: finalQual.titlePromptName,
          titlePromptVersionNumber: finalQual.titlePromptVersionNumber,
          qualifiedAt: finalQual.qualifiedAt?.toISOString() ?? null,
          errorCode: finalQual.errorCode,
          errorMessage: finalQual.errorMessage,
        }
      : null,
  };
}

export async function createPendingImportJob(params: {
  campaignId: string;
  fileId: string;
  batchSize?: number;
  headerMapping?: Record<string, string>;
}) {
  const db = getDb();
  return db.importJob.create({
    data: {
      campaignId: params.campaignId,
      fileId: params.fileId,
      status: "PENDING",
      batchSize: params.batchSize ?? APP_CONFIG.processingDefaults.csvChunkSizeRows,
      ...(params.headerMapping
        ? { headerMapping: params.headerMapping as Prisma.InputJsonValue }
        : {}),
    },
  });
}
