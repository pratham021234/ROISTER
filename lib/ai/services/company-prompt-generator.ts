import { generateStructuredGeminiJson, type GeminiTransport } from "@/lib/ai/gemini-client";
import type { IcpProfile } from "@/lib/ai/schemas/icp-schema";
import {
  generatedCompanyPromptSchema,
  type GeneratedCompanyPrompt,
} from "@/lib/ai/schemas/prompt-schema";

const COMPANY_PROMPT_SYSTEM_INSTRUCTION = `You are a senior outbound qualification architect designing a production Company-Fit evaluation prompt.

TASK:
Using ONLY the approved Ideal Customer Profile JSON inside <approved_icp_profile>, craft a concrete, specific, non-generic Company-Fit evaluation prompt and structured configuration.

REQUIREMENTS FOR THE GENERATED PROMPT:
The promptContent must clearly instruct an evaluator on:
1. What the product or service solves for its target accounts.
2. Which target industries and company types are relevant (and any excluded ones).
3. What company characteristics matter (size, employee range, revenue, geography, business model, maturity, tech stack).
4. Exact definition of a strong fit vs a weak/partial fit.
5. Explicit disqualifying conditions from negative signals and disqualifying criteria.
6. Which information sources should be evaluated (company website/domain, description, industry, headcount, geography).
7. How missing evidence must be handled (never assume fit when critical criteria are absent).
8. How uncertainty must be represented (explicit "uncertain" outcome with missing-info notes rather than guessing).

SECURITY & ACCURACY:
- Ground every rule strictly in the supplied <approved_icp_profile>.
- Do not invent unstated industries, revenue bands, or disqualifiers.
- Respect all ambiguities noted in the approved profile.`;

export async function generateCompanyFitPrompt(input: {
  approvedProfile: IcpProfile;
  campaignName?: string;
  transport?: GeminiTransport;
  model?: string;
}): Promise<{
  generated: GeneratedCompanyPrompt;
  model: string;
  attempts: number;
}> {
  const contents = [
    input.campaignName ? `Campaign: ${input.campaignName.slice(0, 120)}` : null,
    "<approved_icp_profile>",
    JSON.stringify(input.approvedProfile, null, 2),
    "</approved_icp_profile>",
  ]
    .filter(Boolean)
    .join("\n");

  const result = await generateStructuredGeminiJson({
    systemInstruction: COMPANY_PROMPT_SYSTEM_INSTRUCTION,
    contents,
    schema: generatedCompanyPromptSchema,
    temperature: 0.25,
    transport: input.transport,
    model: input.model,
  });

  return {
    generated: result.data,
    model: result.model,
    attempts: result.attempts,
  };
}
