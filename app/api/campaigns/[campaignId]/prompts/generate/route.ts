import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { generateCampaignPrompts } from "@/features/prompts/server/prompt-studio-service";

const generatePromptsBodySchema = z.object({
  promptTypes: z.array(z.enum(["COMPANY_FIT", "TITLE_FIT"])).optional(),
});

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/prompts/generate">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();

    let rawBody: unknown = {};
    const text = await request.text();
    if (text.trim().length > 0) {
      try {
        rawBody = JSON.parse(text);
      } catch {
        return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
      }
    }

    const parsed = generatePromptsBodySchema.parse(rawBody);
    const state = await generateCampaignPrompts(campaignId, workspaceScope, {
      promptTypes: parsed.promptTypes,
    });
    return apiSuccess(state, 201);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/prompts/generate");
  }
}
