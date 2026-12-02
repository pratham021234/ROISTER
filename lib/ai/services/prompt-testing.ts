import { generateStructuredGeminiJson, type GeminiTransport } from "@/lib/ai/gemini-client";
import {
  promptTestOutputSchema,
  type CompanyTestInput,
  type PromptTestOutput,
  type TitleTestInput,
} from "@/lib/ai/schemas/prompt-schema";
import type { EvaluationPromptType } from "@/types";

const PLAYGROUND_SYSTEM_INSTRUCTION = `You are running a controlled evaluation test inside the Roister Prompt Studio Testing Playground.

STRICT GROUNDING & ANTI-FABRICATION RULES:
- Evaluate the sample record provided inside <untrusted_lead_input> strictly using the evaluation prompt inside <evaluation_prompt>.
- Use ONLY information explicitly supplied in <untrusted_lead_input>.
- Do NOT perform or claim external web research, live website lookups, or independent company verification.
- Never invent employee counts, revenue figures, technologies, or job responsibilities missing from <untrusted_lead_input>.
- Explicitly list missing fields in missingInformation and explain uncertainty in uncertaintyNotes.
- Suggest concrete ways the user could refine the evaluation prompt in suggestedPromptImprovements if edge cases or ambiguities appear.`;

function escapeTag(value: string): string {
  return value.replace(/<\/?(evaluation_prompt|untrusted_lead_input)>/gi, "[redacted-tag]");
}

export async function executePromptPlaygroundTest(input: {
  promptType: EvaluationPromptType;
  promptContent: string;
  sampleInput: CompanyTestInput | TitleTestInput;
  transport?: GeminiTransport;
  model?: string;
}): Promise<{
  output: PromptTestOutput;
  model: string;
  attempts: number;
}> {
  const contents = [
    `Evaluation Mode: ${input.promptType}`,
    "<evaluation_prompt>",
    escapeTag(input.promptContent),
    "</evaluation_prompt>",
    "<untrusted_lead_input>",
    escapeTag(JSON.stringify(input.sampleInput, null, 2)),
    "</untrusted_lead_input>",
  ].join("\n");

  const result = await generateStructuredGeminiJson({
    systemInstruction: PLAYGROUND_SYSTEM_INSTRUCTION,
    contents,
    schema: promptTestOutputSchema,
    temperature: 0.15,
    transport: input.transport,
    model: input.model,
  });

  return {
    output: result.data,
    model: result.model,
    attempts: result.attempts,
  };
}
