import type { Prisma } from "@/lib/generated/prisma/client";
import { getDb } from "@/lib/db";
import type { GeminiTransport } from "@/lib/ai/gemini-client";
import { icpProfileSchema } from "@/lib/ai/schemas/icp-schema";
import {
  companyTestInputSchema,
  promptTestRequestSchema,
  savePromptVersionInputSchema,
  titleTestInputSchema,
  type PromptTestOutput,
} from "@/lib/ai/schemas/prompt-schema";
import { generateCompanyFitPrompt } from "@/lib/ai/services/company-prompt-generator";
import { generateTitleFitPrompt } from "@/lib/ai/services/title-prompt-generator";
import { executePromptPlaygroundTest } from "@/lib/ai/services/prompt-testing";
import { requireCampaignForWorkspace } from "@/features/campaigns/server/campaign-service";
import type {
  EvaluationPromptType,
  PromptGenerationSource,
  PromptTestStatus,
  PromptVersionStatus,
} from "@/types";

export class PromptGenerationPrerequisiteError extends Error {
  constructor(
    message = "Approve the campaign's ICP Intelligence profile before generating evaluation prompts."
  ) {
    super(message);
    this.name = "PromptGenerationPrerequisiteError";
  }
}

export class PromptNotFoundError extends Error {
  constructor(message = "Evaluation prompt or version was not found.") {
    super(message);
    this.name = "PromptNotFoundError";
  }
}

export class PromptImmutableError extends Error {
  constructor(
    message = "Approved prompt versions are immutable. Save edits as a new version instead."
  ) {
    super(message);
    this.name = "PromptImmutableError";
  }
}

export interface PromptVersionItem {
  id: string;
  evaluationPromptId: string;
  version: number;
  name: string;
  content: string;
  structuredConfiguration: Record<string, unknown>;
  generationSource: PromptGenerationSource;
  restoredFromVersion: number | null;
  status: PromptVersionStatus;
  model: string | null;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
}

export interface PromptWithVersions {
  id: string;
  campaignId: string;
  promptType: EvaluationPromptType;
  activeVersionId: string | null;
  createdAt: string;
  updatedAt: string;
  versions: PromptVersionItem[];
}

export interface PromptTestRunItem {
  id: string;
  campaignId: string;
  evaluationPromptVersionId: string;
  promptType: EvaluationPromptType;
  promptVersionNumber: number;
  input: Record<string, unknown>;
  output: PromptTestOutput | null;
  status: PromptTestStatus;
  model: string;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface CampaignPromptStudioState {
  campaignId: string;
  campaignName: string;
  icpApproved: boolean;
  icpStatus: string;
  prompts: PromptWithVersions[];
  recentTestRuns: PromptTestRunItem[];
}

function mapVersion(v: {
  id: string;
  evaluationPromptId: string;
  version: number;
  name: string;
  content: string;
  structuredConfiguration: unknown;
  generationSource: PromptGenerationSource;
  restoredFromVersion: number | null;
  status: PromptVersionStatus;
  model: string | null;
  createdAt: Date;
  updatedAt: Date;
  approvedAt: Date | null;
}): PromptVersionItem {
  return {
    id: v.id,
    evaluationPromptId: v.evaluationPromptId,
    version: v.version,
    name: v.name,
    content: v.content,
    structuredConfiguration: (v.structuredConfiguration as Record<string, unknown>) ?? {},
    generationSource: v.generationSource,
    restoredFromVersion: v.restoredFromVersion,
    status: v.status,
    model: v.model,
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
    approvedAt: v.approvedAt?.toISOString() ?? null,
  };
}

export async function getCampaignPromptStudio(
  campaignId: string,
  workspaceId: string
): Promise<CampaignPromptStudioState> {
  const campaign = await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const [analysis, prompts, testRuns] = await Promise.all([
    db.icpAnalysis.findUnique({
      where: { campaignId },
      select: { status: true, approvedProfile: true },
    }),
    db.evaluationPrompt.findMany({
      where: { campaignId },
      orderBy: { promptType: "asc" },
      include: {
        versions: {
          orderBy: { version: "desc" },
        },
      },
    }),
    db.promptTestRun.findMany({
      where: { campaignId },
      orderBy: { createdAt: "desc" },
      take: 25,
      include: {
        promptVersion: {
          select: {
            version: true,
            evaluationPrompt: {
              select: { promptType: true },
            },
          },
        },
      },
    }),
  ]);

  return {
    campaignId: campaign.id,
    campaignName: campaign.name,
    icpApproved: Boolean(analysis?.status === "APPROVED" && analysis.approvedProfile),
    icpStatus: analysis?.status ?? "NOT_STARTED",
    prompts: prompts.map((p) => ({
      id: p.id,
      campaignId: p.campaignId,
      promptType: p.promptType,
      activeVersionId: p.activeVersionId,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      versions: p.versions.map(mapVersion),
    })),
    recentTestRuns: testRuns.map((run) => ({
      id: run.id,
      campaignId: run.campaignId,
      evaluationPromptVersionId: run.evaluationPromptVersionId,
      promptType: run.promptVersion.evaluationPrompt.promptType,
      promptVersionNumber: run.promptVersion.version,
      input: (run.input as Record<string, unknown>) ?? {},
      output: (run.output as PromptTestOutput | null) ?? null,
      status: run.status,
      model: run.model,
      errorCode: run.errorCode,
      errorMessage: run.errorMessage,
      createdAt: run.createdAt.toISOString(),
    })),
  };
}

export async function generateCampaignPrompts(
  campaignId: string,
  workspaceId: string,
  options?: {
    promptTypes?: EvaluationPromptType[];
    transport?: GeminiTransport;
  }
): Promise<CampaignPromptStudioState> {
  const campaign = await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const analysis = await db.icpAnalysis.findUnique({
    where: { campaignId },
  });

  if (!analysis || analysis.status !== "APPROVED" || !analysis.approvedProfile) {
    throw new PromptGenerationPrerequisiteError();
  }

  const approvedProfile = icpProfileSchema.parse(analysis.approvedProfile);
  const requestedTypes: EvaluationPromptType[] =
    options?.promptTypes && options.promptTypes.length > 0
      ? options.promptTypes
      : ["COMPANY_FIT", "TITLE_FIT"];

  const generatedEntries: Array<{
    promptType: EvaluationPromptType;
    name: string;
    content: string;
    configuration: Record<string, unknown>;
    model: string;
  }> = [];

  for (const promptType of requestedTypes) {
    if (promptType === "COMPANY_FIT") {
      const res = await generateCompanyFitPrompt({
        approvedProfile,
        campaignName: campaign.name,
        transport: options?.transport,
      });
      generatedEntries.push({
        promptType: "COMPANY_FIT",
        name: res.generated.promptName,
        content: res.generated.promptContent,
        configuration: res.generated.configuration as unknown as Record<string, unknown>,
        model: res.model,
      });
    } else {
      const res = await generateTitleFitPrompt({
        approvedProfile,
        campaignName: campaign.name,
        transport: options?.transport,
      });
      generatedEntries.push({
        promptType: "TITLE_FIT",
        name: res.generated.promptName,
        content: res.generated.promptContent,
        configuration: res.generated.configuration as unknown as Record<string, unknown>,
        model: res.model,
      });
    }
  }

  await db.$transaction(async (tx) => {
    for (const entry of generatedEntries) {
      const prompt = await tx.evaluationPrompt.upsert({
        where: {
          campaignId_promptType: {
            campaignId,
            promptType: entry.promptType,
          },
        },
        create: {
          campaignId,
          promptType: entry.promptType,
        },
        update: {},
      });

      const latestVersion = await tx.evaluationPromptVersion.findFirst({
        where: { evaluationPromptId: prompt.id },
        orderBy: { version: "desc" },
        select: { version: true },
      });

      const nextVersion = (latestVersion?.version ?? 0) + 1;

      const createdVersion = await tx.evaluationPromptVersion.create({
        data: {
          evaluationPromptId: prompt.id,
          version: nextVersion,
          name: entry.name,
          content: entry.content,
          structuredConfiguration: entry.configuration as Prisma.InputJsonValue,
          generationSource: "AI_GENERATED",
          status: "DRAFT",
          model: entry.model,
        },
      });

      if (!prompt.activeVersionId) {
        await tx.evaluationPrompt.update({
          where: { id: prompt.id },
          data: { activeVersionId: createdVersion.id },
        });
      }
    }
  });

  return getCampaignPromptStudio(campaignId, workspaceId);
}

export async function listPromptVersions(
  campaignId: string,
  workspaceId: string,
  promptId: string
): Promise<PromptVersionItem[]> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const prompt = await db.evaluationPrompt.findFirst({
    where: { id: promptId, campaignId },
    include: {
      versions: {
        orderBy: { version: "desc" },
      },
    },
  });

  if (!prompt) {
    throw new PromptNotFoundError();
  }

  return prompt.versions.map(mapVersion);
}

export async function createPromptVersion(
  campaignId: string,
  workspaceId: string,
  promptId: string,
  rawInput: unknown
): Promise<PromptVersionItem> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const parsed = savePromptVersionInputSchema.parse(rawInput);
  const db = getDb();

  const prompt = await db.evaluationPrompt.findFirst({
    where: { id: promptId, campaignId },
    include: {
      versions: {
        orderBy: { version: "desc" },
      },
    },
  });

  if (!prompt) {
    throw new PromptNotFoundError();
  }

  const latestVersion = prompt.versions[0];

  return db.$transaction(async (tx) => {
    const nextVersionNumber = (latestVersion?.version ?? 0) + 1;

    if (parsed.restoreFromVersionId) {
      const source = prompt.versions.find((v) => v.id === parsed.restoreFromVersionId);
      if (!source) {
        throw new PromptNotFoundError("Source prompt version to restore was not found.");
      }

      const restored = await tx.evaluationPromptVersion.create({
        data: {
          evaluationPromptId: prompt.id,
          version: nextVersionNumber,
          name: parsed.name ?? source.name,
          content: source.content,
          structuredConfiguration: source.structuredConfiguration as Prisma.InputJsonValue,
          generationSource: "RESTORED",
          restoredFromVersion: source.version,
          status: "DRAFT",
          model: source.model,
        },
      });

      return mapVersion(restored);
    }

    if (!parsed.content) {
      throw new Error("Prompt content is required when creating a new prompt version.");
    }

    const created = await tx.evaluationPromptVersion.create({
      data: {
        evaluationPromptId: prompt.id,
        version: nextVersionNumber,
        name:
          parsed.name ??
          latestVersion?.name ??
          (prompt.promptType === "COMPANY_FIT" ? "Company Fit Prompt" : "Title Fit Prompt"),
        content: parsed.content,
        structuredConfiguration: (latestVersion?.structuredConfiguration ??
          {}) as Prisma.InputJsonValue,
        generationSource: "USER_EDITED",
        status: "DRAFT",
        model: latestVersion?.model ?? null,
      },
    });

    return mapVersion(created);
  });
}

export async function approvePromptVersion(
  campaignId: string,
  workspaceId: string,
  promptId: string,
  versionId: string
): Promise<PromptVersionItem> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const db = getDb();

  const prompt = await db.evaluationPrompt.findFirst({
    where: { id: promptId, campaignId },
  });

  if (!prompt) {
    throw new PromptNotFoundError();
  }

  const target = await db.evaluationPromptVersion.findFirst({
    where: { id: versionId, evaluationPromptId: prompt.id },
  });

  if (!target) {
    throw new PromptNotFoundError("Prompt version not found for this prompt.");
  }

  const approved = await db.$transaction(async (tx) => {
    await tx.evaluationPromptVersion.updateMany({
      where: {
        evaluationPromptId: prompt.id,
        status: "APPROVED",
        id: { not: target.id },
      },
      data: { status: "ARCHIVED" },
    });

    const updatedVersion = await tx.evaluationPromptVersion.update({
      where: { id: target.id },
      data: {
        status: "APPROVED",
        approvedAt: target.approvedAt ?? new Date(),
      },
    });

    await tx.evaluationPrompt.update({
      where: { id: prompt.id },
      data: { activeVersionId: updatedVersion.id },
    });

    return updatedVersion;
  });

  return mapVersion(approved);
}

export async function runPlaygroundTest(
  campaignId: string,
  workspaceId: string,
  rawRequest: unknown,
  options?: { transport?: GeminiTransport }
): Promise<PromptTestRunItem> {
  await requireCampaignForWorkspace(campaignId, workspaceId);
  const parsed = promptTestRequestSchema.parse(rawRequest);
  const db = getDb();

  const version = await db.evaluationPromptVersion.findFirst({
    where: {
      id: parsed.evaluationPromptVersionId,
      evaluationPrompt: { campaignId },
    },
    include: {
      evaluationPrompt: {
        select: { promptType: true },
      },
    },
  });

  if (!version) {
    throw new PromptNotFoundError("Prompt version not found for this campaign.");
  }

  const promptType = version.evaluationPrompt.promptType;
  const validatedInput =
    promptType === "COMPANY_FIT"
      ? companyTestInputSchema.parse(parsed.input)
      : titleTestInputSchema.parse(parsed.input);

  try {
    const execution = await executePromptPlaygroundTest({
      promptType,
      promptContent: version.content,
      sampleInput: validatedInput,
      transport: options?.transport,
    });

    const testRun = await db.promptTestRun.create({
      data: {
        campaignId,
        evaluationPromptVersionId: version.id,
        input: validatedInput as Prisma.InputJsonValue,
        output: execution.output as unknown as Prisma.InputJsonValue,
        status: "COMPLETED",
        model: execution.model,
      },
    });

    return {
      id: testRun.id,
      campaignId: testRun.campaignId,
      evaluationPromptVersionId: testRun.evaluationPromptVersionId,
      promptType,
      promptVersionNumber: version.version,
      input: validatedInput,
      output: execution.output,
      status: testRun.status,
      model: testRun.model,
      errorCode: null,
      errorMessage: null,
      createdAt: testRun.createdAt.toISOString(),
    };
  } catch (err: unknown) {
    const errorCode =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "AI_PROVIDER_ERROR";
    const errorMessage = err instanceof Error ? err.message : "Prompt playground test failed.";

    await db.promptTestRun.create({
      data: {
        campaignId,
        evaluationPromptVersionId: version.id,
        input: validatedInput as Prisma.InputJsonValue,
        status: "FAILED",
        model: version.model ?? "unconfigured",
        errorCode,
        errorMessage,
      },
    });

    throw err;
  }
}
