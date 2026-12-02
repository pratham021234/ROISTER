import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GeminiTransport } from "@/lib/ai/gemini-client";
import type { IcpProfile } from "@/lib/ai/schemas/icp-schema";

const APPROVED_ICP: IcpProfile = {
  companyProfile: {
    summary: "B2B FinTech and SaaS companies with 100-500 employees in the US.",
    targetIndustries: ["FinTech", "B2B SaaS"],
    preferredCompanyTypes: ["Software"],
    companySize: "100-500 employees",
    employeeCountRange: { min: 100, max: 500, label: "100-500" },
    revenueRange: { min: null, max: null, label: null },
    geography: ["United States"],
    businessModels: ["B2B"],
    preferredMaturity: ["Series B+"],
    technologiesOrPlatforms: ["Salesforce"],
  },
  companySignals: {
    positiveSignals: {
      strongCharacteristics: ["Multi-entity billing"],
      businessChallenges: ["Manual close"],
      technologyIndicators: ["NetSuite"],
      growthIndicators: ["Expanding finance team"],
      operationalRequirements: [],
      otherExplicitCriteria: [],
    },
    negativeSignals: {
      excludedIndustries: ["Gambling"],
      excludedCompanyTypes: ["Agencies"],
      sizeRestrictions: ["< 50 employees"],
      geographicExclusions: [],
      otherDisqualifiers: [],
    },
  },
  buyerPersonas: [
    {
      personaName: "VP Finance",
      jobTitles: ["VP Finance", "Head of Finance"],
      seniority: "VP",
      department: "Finance",
      decisionMakingAuthority: "decision_maker",
      buyingInfluence: "Economic buyer",
      responsibilities: ["Financial close"],
      productRelevance: "Core user and budget owner",
    },
  ],
  qualificationPriorities: {
    mandatoryCriteria: ["B2B SaaS or FinTech"],
    strongPreferenceCriteria: ["100-500 employees"],
    optionalCriteria: [],
    disqualifyingCriteria: ["Agencies"],
  },
  ambiguities: {
    missingCompanySize: false,
    unspecifiedGeography: false,
    ambiguousIndustries: false,
    missingBuyerPersonas: false,
    conflictingInstructions: [],
    unclearRequirements: [],
    summaryNotes: [],
  },
  evidence: [],
};

const GENERATED_COMPANY_PROMPT = {
  promptName: "FinTech Mid-Market Company Fit",
  promptContent:
    "Evaluate whether the target company is a US-based B2B SaaS or FinTech organization with 100-500 employees experiencing multi-entity billing complexity. Disqualify agencies or firms under 50 employees. If headcount or industry evidence is missing, mark as uncertain.",
  configuration: {
    productValueProposition: "Automates financial close and multi-entity revenue reporting.",
    targetIndustries: ["FinTech", "B2B SaaS"],
    keyCharacteristics: ["100-500 employees", "US headquartered"],
    strongFitDefinition: "US FinTech or B2B SaaS with 100-500 employees and NetSuite/Salesforce.",
    weakFitDefinition: "Adjacent software firms with unclear headcount.",
    disqualifyingRules: ["Agencies", "Gambling", "Under 50 employees"],
    informationSources: ["Company description", "Industry", "Website", "Employee count"],
    missingEvidencePolicy: "Do not assume headcount or industry when omitted.",
    uncertaintyHandling: "Return uncertain and list missing evidence fields.",
  },
};

const GENERATED_TITLE_PROMPT = {
  promptName: "Finance Leadership Title Fit",
  promptContent:
    "Evaluate whether the contact holds senior financial leadership authority such as VP Finance, Head of Finance, or Controller. Exclude junior accounting clerks or non-finance functions. Return uncertain when title is ambiguous without departmental context.",
  configuration: {
    targetTitles: ["VP Finance", "Head of Finance"],
    relevantDepartments: ["Finance", "Accounting"],
    seniorityRequirements: "VP, Head, or Director level",
    decisionResponsibilities: ["Financial close", "Budget approval"],
    buyingInfluenceGuidance: "Economic buyer for financial operations software.",
    excludedTitles: ["Intern", "Accounting Clerk", "Recruiter"],
    adjacentTitles: ["Chief Accounting Officer", "Director of Finance"],
    ambiguousTitlePolicy: "Treat generic titles like 'Lead' as uncertain without department.",
    insufficientInfoPolicy: "Flag missing department/seniority context explicitly.",
  },
};

type PromptRecord = {
  id: string;
  campaignId: string;
  promptType: "COMPANY_FIT" | "TITLE_FIT";
  activeVersionId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type VersionRecord = {
  id: string;
  evaluationPromptId: string;
  version: number;
  name: string;
  content: string;
  structuredConfiguration: Record<string, unknown>;
  generationSource: "AI_GENERATED" | "USER_EDITED" | "RESTORED";
  restoredFromVersion: number | null;
  status: "DRAFT" | "APPROVED" | "ARCHIVED";
  model: string | null;
  createdAt: Date;
  updatedAt: Date;
  approvedAt: Date | null;
};

const dbState = {
  icpApproved: true,
  prompts: [] as PromptRecord[],
  versions: [] as VersionRecord[],
  testRuns: [] as Array<Record<string, unknown>>,
};

vi.mock("@/lib/db", () => ({
  getDb: () => {
    const tx = {
      evaluationPrompt: {
        upsert: async ({
          where,
          create,
        }: {
          where: {
            campaignId_promptType: { campaignId: string; promptType: "COMPANY_FIT" | "TITLE_FIT" };
          };
          create: { campaignId: string; promptType: "COMPANY_FIT" | "TITLE_FIT" };
        }) => {
          const existing = dbState.prompts.find(
            (p) =>
              p.campaignId === where.campaignId_promptType.campaignId &&
              p.promptType === where.campaignId_promptType.promptType
          );
          if (existing) return existing;
          const now = new Date();
          const created: PromptRecord = {
            id: `prompt_${dbState.prompts.length + 1}`,
            campaignId: create.campaignId,
            promptType: create.promptType,
            activeVersionId: null,
            createdAt: now,
            updatedAt: now,
          };
          dbState.prompts.push(created);
          return created;
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<PromptRecord> }) => {
          const target = dbState.prompts.find((p) => p.id === where.id)!;
          Object.assign(target, data, { updatedAt: new Date() });
          return target;
        },
      },
      evaluationPromptVersion: {
        findFirst: async ({ where }: { where: { evaluationPromptId: string } }) => {
          const matching = dbState.versions
            .filter((v) => v.evaluationPromptId === where.evaluationPromptId)
            .sort((a, b) => b.version - a.version);
          return matching[0] ?? null;
        },
        create: async ({ data }: { data: Record<string, unknown> }) => {
          const now = new Date();
          const created: VersionRecord = {
            id: `ver_${dbState.versions.length + 1}`,
            evaluationPromptId: String(data.evaluationPromptId),
            version: Number(data.version),
            name: String(data.name),
            content: String(data.content),
            structuredConfiguration:
              (data.structuredConfiguration as Record<string, unknown>) ?? {},
            generationSource: data.generationSource as VersionRecord["generationSource"],
            restoredFromVersion: (data.restoredFromVersion as number | null) ?? null,
            status: (data.status as VersionRecord["status"]) ?? "DRAFT",
            model: (data.model as string | null) ?? null,
            createdAt: now,
            updatedAt: now,
            approvedAt: null,
          };
          dbState.versions.push(created);
          return created;
        },
        updateMany: async ({
          where,
          data,
        }: {
          where: { evaluationPromptId: string; status: string; id?: { not: string } };
          data: Partial<VersionRecord>;
        }) => {
          let count = 0;
          for (const v of dbState.versions) {
            if (
              v.evaluationPromptId === where.evaluationPromptId &&
              v.status === where.status &&
              (!where.id?.not || v.id !== where.id.not)
            ) {
              Object.assign(v, data, { updatedAt: new Date() });
              count += 1;
            }
          }
          return { count };
        },
        update: async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<VersionRecord>;
        }) => {
          const target = dbState.versions.find((v) => v.id === where.id)!;
          Object.assign(target, data, { updatedAt: new Date() });
          return target;
        },
      },
    };

    return {
      campaign: {
        findFirst: async ({ where }: { where: { id: string } }) =>
          where.id === "cmp_1"
            ? { id: "cmp_1", workspaceId: "default-workspace", name: "FinTech Q4" }
            : null,
      },
      icpAnalysis: {
        findUnique: async () =>
          dbState.icpApproved
            ? { status: "APPROVED", approvedProfile: APPROVED_ICP }
            : { status: "REVIEW_REQUIRED", approvedProfile: null },
      },
      evaluationPrompt: {
        ...tx.evaluationPrompt,
        findMany: async () =>
          dbState.prompts.map((p) => ({
            ...p,
            versions: dbState.versions
              .filter((v) => v.evaluationPromptId === p.id)
              .sort((a, b) => b.version - a.version),
          })),
        findFirst: async ({ where }: { where: { id: string; campaignId: string } }) => {
          const p = dbState.prompts.find(
            (item) => item.id === where.id && item.campaignId === where.campaignId
          );
          if (!p) return null;
          return {
            ...p,
            versions: dbState.versions
              .filter((v) => v.evaluationPromptId === p.id)
              .sort((a, b) => b.version - a.version),
          };
        },
      },
      evaluationPromptVersion: tx.evaluationPromptVersion,
      promptTestRun: {
        findMany: async () => [],
      },
      $transaction: async <T>(fn: (arg: typeof tx) => Promise<T>) => fn(tx),
    };
  },
}));

import {
  approvePromptVersion,
  createPromptVersion,
  generateCampaignPrompts,
  PromptGenerationPrerequisiteError,
} from "@/features/prompts/server/prompt-studio-service";

describe("Prompt generation and immutable prompt versioning", () => {
  beforeEach(() => {
    dbState.icpApproved = true;
    dbState.prompts = [];
    dbState.versions = [];
    dbState.testRuns = [];
  });

  it("blocks prompt generation when ICP is not yet approved", async () => {
    dbState.icpApproved = false;
    await expect(generateCampaignPrompts("cmp_1", "default-workspace")).rejects.toThrowError(
      PromptGenerationPrerequisiteError
    );
  });

  it("generates Company-Fit and Title-Fit v1 prompts from approved ICP and handles invalid AI responses", async () => {
    let callCount = 0;
    const validTransport: GeminiTransport = {
      async generateJsonText() {
        callCount += 1;
        return {
          text: JSON.stringify(callCount === 1 ? GENERATED_COMPANY_PROMPT : GENERATED_TITLE_PROMPT),
        };
      },
    };

    const studio = await generateCampaignPrompts("cmp_1", "default-workspace", {
      transport: validTransport,
    });

    expect(studio.prompts).toHaveLength(2);
    const companyPrompt = studio.prompts.find((p) => p.promptType === "COMPANY_FIT")!;
    const titlePrompt = studio.prompts.find((p) => p.promptType === "TITLE_FIT")!;
    expect(companyPrompt.versions[0]?.version).toBe(1);
    expect(companyPrompt.versions[0]?.status).toBe("DRAFT");
    expect(titlePrompt.versions[0]?.version).toBe(1);
    expect(titlePrompt.versions[0]?.content).toContain("VP Finance");

    const invalidTransport: GeminiTransport = {
      async generateJsonText() {
        return { text: JSON.stringify({ promptName: "Too short" }) };
      },
    };

    await expect(
      generateCampaignPrompts("cmp_1", "default-workspace", {
        promptTypes: ["COMPANY_FIT"],
        transport: invalidTransport,
      })
    ).rejects.toMatchObject({ code: "AI_SCHEMA_VALIDATION_FAILED" });
  });

  it("supports creating v2, approving v1 without silent overwrite, and restoring v1 as a new editable draft", async () => {
    const validTransport: GeminiTransport = {
      async generateJsonText() {
        return { text: JSON.stringify(GENERATED_COMPANY_PROMPT) };
      },
    };

    const studio = await generateCampaignPrompts("cmp_1", "default-workspace", {
      promptTypes: ["COMPANY_FIT"],
      transport: validTransport,
    });

    const prompt = studio.prompts[0]!;
    const v1 = prompt.versions[0]!;

    // Approve v1
    const approvedV1 = await approvePromptVersion("cmp_1", "default-workspace", prompt.id, v1.id);
    expect(approvedV1.status).toBe("APPROVED");

    // Save edited content as v2 — v1 remains intact and APPROVED
    const v2 = await createPromptVersion("cmp_1", "default-workspace", prompt.id, {
      name: "FinTech Mid-Market v2",
      content:
        "Updated evaluation criteria: require explicit US headquarters and at least 100 employees with multi-entity finance workflows.",
    });
    expect(v2.version).toBe(2);
    expect(v2.status).toBe("DRAFT");
    expect(v2.generationSource).toBe("USER_EDITED");
    expect(dbState.versions.find((v) => v.id === v1.id)?.status).toBe("APPROVED");
    expect(dbState.versions.find((v) => v.id === v1.id)?.content).toBe(
      GENERATED_COMPANY_PROMPT.promptContent
    );

    // Restore v1 as v3 editable DRAFT
    const v3 = await createPromptVersion("cmp_1", "default-workspace", prompt.id, {
      restoreFromVersionId: v1.id,
    });
    expect(v3.version).toBe(3);
    expect(v3.status).toBe("DRAFT");
    expect(v3.generationSource).toBe("RESTORED");
    expect(v3.restoredFromVersion).toBe(1);
    expect(v3.content).toBe(v1.content);
  });
});
