import { generateStructuredGeminiJson, type GeminiTransport } from "@/lib/ai/gemini-client";
import type { IcpProfile } from "@/lib/ai/schemas/icp-schema";
import {
  generatedTitlePromptSchema,
  type GeneratedTitlePrompt,
} from "@/lib/ai/schemas/prompt-schema";

const TITLE_PROMPT_SYSTEM_INSTRUCTION = `You are a senior outbound qualification architect designing a production Decision-Maker Title-Fit evaluation prompt.

TASK:
Using ONLY the approved Ideal Customer Profile JSON inside <approved_icp_profile>, craft a concrete, specific, non-generic Title-Fit evaluation prompt and structured configuration.

REQUIREMENTS FOR THE GENERATED PROMPT:
The promptContent must clearly instruct an evaluator on:
1. Target job titles and buyer personas derived from the approved ICP.
2. Relevant departments and functional ownership areas.
3. Seniority requirements (executive, VP, director, manager, etc.).
4. Decision-making authority and expected responsibilities.
5. Buying influence (economic buyer, technical champion, influencer, blocker).
6. Excluded titles or non-target functions.
7. Adjacent or equivalent job titles that map to the approved personas.
8. How ambiguous or abbreviated job titles (e.g., "Head of Ops", "Principal", "Lead") should be evaluated.
9. How insufficient contact information must be represented (flag as uncertain rather than fabricating seniority or authority).

SECURITY & ACCURACY:
- Ground every rule strictly in the supplied <approved_icp_profile>.
- Do not invent buyer personas or seniority levels absent from the approved ICP.`;

export async function generateTitleFitPrompt(input: {
  approvedProfile: IcpProfile;
  campaignName?: string;
  transport?: GeminiTransport;
  model?: string;
}): Promise<{
  generated: GeneratedTitlePrompt;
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
    systemInstruction: TITLE_PROMPT_SYSTEM_INSTRUCTION,
    contents,
    schema: generatedTitlePromptSchema,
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
