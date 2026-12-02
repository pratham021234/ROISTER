import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { GeminiServiceError, type GeminiTransport } from "@/lib/ai/gemini-client";
import type { PromptTestOutput } from "@/lib/ai/schemas/prompt-schema";

const playgroundDbState = {
  versions: [
    {
      id: "ver_1",
      version: 1,
      content: "Evaluate US FinTech companies with 100-500 employees.",
      model: "gemini-2.5-flash",
      evaluationPrompt: {
        campaignId: "cmp_1",
        promptType: "COMPANY_FIT" as const,
      },
    },
    {
      id: "ver_2",
      version: 2,
      content: "Evaluate VP Finance / Head of Finance titles.",
      model: "gemini-2.5-flash",
      evaluationPrompt: {
        campaignId: "cmp_1",
        promptType: "TITLE_FIT" as const,
      },
    },
  ],
  testRuns: [] as Array<{
    id: string;
    campaignId: string;
    evaluationPromptVersionId: string;
    input: unknown;
    output?: unknown;
    status: "COMPLETED" | "FAILED";
    model: string;
    errorCode?: string | null;
    errorMessage?: string | null;
    createdAt: Date;
  }>,
};

vi.mock("@/lib/db", () => ({
  getDb: () => ({
    campaign: {
      findFirst: async ({ where }: { where: { id: string } }) =>
        where.id === "cmp_1"
          ? { id: "cmp_1", workspaceId: "default-workspace", name: "FinTech Q4" }
          : null,
    },
    evaluationPromptVersion: {
      findFirst: async ({
        where,
      }: {
        where: { id: string; evaluationPrompt: { campaignId: string } };
      }) => {
        return (
          playgroundDbState.versions.find(
            (v) =>
              v.id === where.id &&
              v.evaluationPrompt.campaignId === where.evaluationPrompt.campaignId
          ) ?? null
        );
      },
    },
    promptTestRun: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const record = {
          id: `run_${playgroundDbState.testRuns.length + 1}`,
          campaignId: String(data.campaignId),
          evaluationPromptVersionId: String(data.evaluationPromptVersionId),
          input: data.input,
          output: data.output,
          status: data.status as "COMPLETED" | "FAILED",
          model: String(data.model),
          errorCode: (data.errorCode as string | null) ?? null,
          errorMessage: (data.errorMessage as string | null) ?? null,
          createdAt: new Date(),
        };
        playgroundDbState.testRuns.push(record);
        return record;
      },
    },
  }),
}));

import { runPlaygroundTest } from "@/features/prompts/server/prompt-studio-service";

const VALID_TEST_OUTPUT: PromptTestOutput = {
  verdict: "strong_fit",
  confidence: "high",
  reasoningSummary: "Company is a US FinTech platform with 220 employees matching ICP range.",
  supportingEvidence: ["Industry: FinTech", "Employee count: 220", "Geography: United States"],
  missingInformation: ["Tech stack not specified in sample input"],
  uncertaintyNotes: "ERP/CRM usage is unverified from supplied fields.",
  suggestedPromptImprovements: [
    "Clarify whether missing tech stack reduces confidence to moderate.",
  ],
};

describe("Prompt testing playground", () => {
  beforeEach(() => {
    playgroundDbState.testRuns = [];
  });

  it("executes valid company-fit and title-fit tests and binds each run to its exact prompt version", async () => {
    const transport: GeminiTransport = {
      async generateJsonText() {
        return { text: JSON.stringify(VALID_TEST_OUTPUT) };
      },
    };

    const companyRun = await runPlaygroundTest(
      "cmp_1",
      "default-workspace",
      {
        evaluationPromptVersionId: "ver_1",
        input: {
          companyName: "Acme Payments",
          industry: "FinTech",
          employeeCount: "220",
          geography: "United States",
        },
      },
      { transport }
    );

    expect(companyRun.status).toBe("COMPLETED");
    expect(companyRun.evaluationPromptVersionId).toBe("ver_1");
    expect(companyRun.promptVersionNumber).toBe(1);
    expect(companyRun.output?.verdict).toBe("strong_fit");

    const titleRun = await runPlaygroundTest(
      "cmp_1",
      "default-workspace",
      {
        evaluationPromptVersionId: "ver_2",
        input: {
          personName: "Jordan Taylor",
          jobTitle: "VP of Finance",
          department: "Finance",
        },
      },
      { transport }
    );

    expect(titleRun.evaluationPromptVersionId).toBe("ver_2");
    expect(titleRun.promptVersionNumber).toBe(2);
    expect(playgroundDbState.testRuns).toHaveLength(2);
    expect(playgroundDbState.testRuns[0]?.evaluationPromptVersionId).toBe("ver_1");
    expect(playgroundDbState.testRuns[1]?.evaluationPromptVersionId).toBe("ver_2");
  });

  it("rejects invalid playground test inputs via Zod", async () => {
    await expect(
      runPlaygroundTest("cmp_1", "default-workspace", {
        evaluationPromptVersionId: "ver_1",
        input: { companyName: "   " },
      })
    ).rejects.toBeInstanceOf(ZodError);

    await expect(
      runPlaygroundTest("cmp_1", "default-workspace", {
        evaluationPromptVersionId: "ver_2",
        input: { jobTitle: "" },
      })
    ).rejects.toBeInstanceOf(ZodError);
  });

  it("persists failed test runs when AI output is invalid or provider fails", async () => {
    const invalidOutputTransport: GeminiTransport = {
      async generateJsonText() {
        return { text: JSON.stringify({ verdict: "unknown_enum_value" }) };
      },
    };

    await expect(
      runPlaygroundTest(
        "cmp_1",
        "default-workspace",
        {
          evaluationPromptVersionId: "ver_1",
          input: { companyName: "Acme Payments" },
        },
        { transport: invalidOutputTransport }
      )
    ).rejects.toMatchObject({ code: "AI_SCHEMA_VALIDATION_FAILED" });

    expect(playgroundDbState.testRuns).toHaveLength(1);
    expect(playgroundDbState.testRuns[0]?.status).toBe("FAILED");
    expect(playgroundDbState.testRuns[0]?.errorCode).toBe("AI_SCHEMA_VALIDATION_FAILED");

    const providerFailTransport: GeminiTransport = {
      async generateJsonText() {
        throw Object.assign(new Error("API key invalid"), { status: 403 });
      },
    };

    await expect(
      runPlaygroundTest(
        "cmp_1",
        "default-workspace",
        {
          evaluationPromptVersionId: "ver_1",
          input: { companyName: "Acme Payments" },
        },
        { transport: providerFailTransport }
      )
    ).rejects.toBeInstanceOf(GeminiServiceError);

    expect(playgroundDbState.testRuns).toHaveLength(2);
    expect(playgroundDbState.testRuns[1]?.status).toBe("FAILED");
  });
});
