import type { Prisma } from "@/lib/generated/prisma/client";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import type { GeminiTransport } from "@/lib/ai/gemini-client";
import {
  icpProfileSchema,
  validateIcpApprovalReadiness,
  type IcpProfile,
} from "@/lib/ai/schemas/icp-schema";
import { extractStructuredIcp } from "@/lib/ai/services/icp-extraction";
import { requireCampaignForWorkspace } from "@/features/campaigns/server/campaign-service";
import type { IcpAnalysisStatus, IcpExtractionStatus } from "@/types";

export class IcpMissingDocumentError extends Error {
  constructor(message = "Upload an extractable ICP PDF before running AI analysis.") {
    super(message);
    this.name = "IcpMissingDocumentError";
  }
}

export class IcpApprovalError extends Error {
  public readonly missingRequirements: string[];

  constructor(missingRequirements: string[]) {
    super(missingRequirements[0] ?? "ICP profile is missing required criteria for approval.");
    this.name = "IcpApprovalError";
    this.missingRequirements = missingRequirements;
  }
}

export interface CampaignIntelligenceState {
  campaignId: string;
  campaignName: string;
  icpDocument: {
    id: string;
    fileId: string;
    fileName: string;
    extractionStatus: IcpExtractionStatus;
    pageCount: number | null;
    characterCount: number;
    errorMessage: string | null;
  } | null;
  analysis: {
    id: string;
    status: IcpAnalysisStatus;
    sourceDocumentId: string | null;
    structuredExtraction: IcpProfile | null;
    editedProfile: IcpProfile | null;
    approvedProfile: IcpProfile | null;
    model: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    createdAt: string;
    updatedAt: string;
    approvedAt: string | null;
  } | null;
}

function parseJsonProfile(value: unknown): IcpProfile | null {
  if (!value) return null;
  const parsed = icpProfileSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export async function getCampaignIntelligence(
  campaignId: string,
  workspaceId: string
): Promise<CampaignIntelligenceState> {
  const campaign = await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const [activeDoc, analysis] = await Promise.all([
    db.icpDocument.findFirst({
      where: { campaignId, file: { isActive: true } },
      orderBy: { createdAt: "desc" },
      include: { file: true },
    }),
    db.icpAnalysis.findUnique({
      where: { campaignId },
    }),
  ]);

  return {
    campaignId: campaign.id,
    campaignName: campaign.name,
    icpDocument: activeDoc
      ? {
          id: activeDoc.id,
          fileId: activeDoc.fileId,
          fileName: activeDoc.file.originalFileName,
          extractionStatus: activeDoc.extractionStatus,
          pageCount: activeDoc.pageCount,
          characterCount: activeDoc.characterCount,
          errorMessage: activeDoc.errorMessage,
        }
      : null,
    analysis: analysis
      ? {
          id: analysis.id,
          status: analysis.status,
          sourceDocumentId: analysis.sourceDocumentId,
          structuredExtraction: parseJsonProfile(analysis.structuredExtraction),
          editedProfile: parseJsonProfile(analysis.editedProfile),
          approvedProfile: parseJsonProfile(analysis.approvedProfile),
          model: analysis.model,
          errorCode: analysis.errorCode,
          errorMessage: analysis.errorMessage,
          createdAt: analysis.createdAt.toISOString(),
          updatedAt: analysis.updatedAt.toISOString(),
          approvedAt: analysis.approvedAt?.toISOString() ?? null,
        }
      : null,
  };
}

export async function analyzeCampaignIcp(
  campaignId: string,
  workspaceId: string,
  options?: { force?: boolean; transport?: GeminiTransport }
): Promise<{ state: CampaignIntelligenceState; cached: boolean }> {
  const campaign = await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const activeDoc = await db.icpDocument.findFirst({
    where: { campaignId, file: { isActive: true } },
    orderBy: { createdAt: "desc" },
  });

  if (!activeDoc) {
    throw new IcpMissingDocumentError("No ICP PDF has been uploaded to this campaign yet.");
  }

  if (activeDoc.extractionStatus !== "EXTRACTED" || !activeDoc.extractedText?.trim()) {
    throw new IcpMissingDocumentError(
      activeDoc.errorMessage ?? "The uploaded ICP PDF has no extractable text to analyze."
    );
  }

  const existingAnalysis = await db.icpAnalysis.findUnique({
    where: { campaignId },
  });

  if (
    !options?.force &&
    existingAnalysis &&
    existingAnalysis.sourceDocumentId === activeDoc.id &&
    (existingAnalysis.status === "REVIEW_REQUIRED" || existingAnalysis.status === "APPROVED") &&
    existingAnalysis.structuredExtraction
  ) {
    const state = await getCampaignIntelligence(campaignId, workspaceId);
    return { state, cached: true };
  }

  const configuredModel = getServerEnv().GEMINI_MODEL;

  await db.icpAnalysis.upsert({
    where: { campaignId },
    create: {
      campaignId,
      sourceDocumentId: activeDoc.id,
      status: "PROCESSING",
      model: configuredModel,
    },
    update: {
      sourceDocumentId: activeDoc.id,
      status: "PROCESSING",
      model: configuredModel,
      errorCode: null,
      errorMessage: null,
    },
  });

  try {
    const extraction = await extractStructuredIcp({
      icpText: activeDoc.extractedText,
      campaignName: campaign.name,
      pageCount: activeDoc.pageCount,
      transport: options?.transport,
    });

    await db.icpAnalysis.update({
      where: { campaignId },
      data: {
        sourceDocumentId: activeDoc.id,
        status: "REVIEW_REQUIRED",
        rawExtraction: { rawText: extraction.rawText } as Prisma.InputJsonValue,
        structuredExtraction: extraction.profile as unknown as Prisma.InputJsonValue,
        // Never overwrite existing editedProfile or approvedProfile on re-analysis
        ...(existingAnalysis?.editedProfile
          ? {}
          : { editedProfile: extraction.profile as unknown as Prisma.InputJsonValue }),
        model: extraction.model,
        errorCode: null,
        errorMessage: null,
      },
    });

    const state = await getCampaignIntelligence(campaignId, workspaceId);
    return { state, cached: false };
  } catch (err: unknown) {
    const errorCode =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "AI_PROVIDER_ERROR";
    const errorMessage = err instanceof Error ? err.message : "Failed to analyze ICP document.";

    await db.icpAnalysis.update({
      where: { campaignId },
      data: {
        status: "FAILED",
        errorCode,
        errorMessage,
      },
    });

    throw err;
  }
}

export async function saveCampaignIcpDraft(
  campaignId: string,
  workspaceId: string,
  rawProfile: unknown
): Promise<CampaignIntelligenceState> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const parsed = icpProfileSchema.parse(rawProfile);
  const db = getDb();

  const existing = await db.icpAnalysis.findUnique({
    where: { campaignId },
  });

  if (!existing) {
    await db.icpAnalysis.create({
      data: {
        campaignId,
        status: "REVIEW_REQUIRED",
        editedProfile: parsed as unknown as Prisma.InputJsonValue,
      },
    });
  } else {
    await db.icpAnalysis.update({
      where: { campaignId },
      data: {
        editedProfile: parsed as unknown as Prisma.InputJsonValue,
        status: existing.status === "APPROVED" ? "REVIEW_REQUIRED" : existing.status,
      },
    });
  }

  return getCampaignIntelligence(campaignId, workspaceId);
}

export async function approveCampaignIcp(
  campaignId: string,
  workspaceId: string,
  rawProfile?: unknown
): Promise<CampaignIntelligenceState> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const existing = await db.icpAnalysis.findUnique({
    where: { campaignId },
  });

  const candidateRaw =
    rawProfile !== undefined
      ? rawProfile
      : (existing?.editedProfile ?? existing?.structuredExtraction);

  if (!candidateRaw) {
    throw new IcpApprovalError(["No extracted or edited ICP profile exists to approve."]);
  }

  const parsed = icpProfileSchema.parse(candidateRaw);
  const readiness = validateIcpApprovalReadiness(parsed);

  if (!readiness.valid) {
    throw new IcpApprovalError(readiness.missingRequirements);
  }

  const now = new Date();
  await db.icpAnalysis.upsert({
    where: { campaignId },
    create: {
      campaignId,
      status: "APPROVED",
      editedProfile: parsed as unknown as Prisma.InputJsonValue,
      approvedProfile: parsed as unknown as Prisma.InputJsonValue,
      approvedAt: now,
    },
    update: {
      status: "APPROVED",
      editedProfile: parsed as unknown as Prisma.InputJsonValue,
      approvedProfile: parsed as unknown as Prisma.InputJsonValue,
      errorCode: null,
      errorMessage: null,
      approvedAt: now,
    },
  });

  return getCampaignIntelligence(campaignId, workspaceId);
}
