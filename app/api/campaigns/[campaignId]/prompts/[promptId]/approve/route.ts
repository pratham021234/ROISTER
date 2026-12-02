import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { approvePromptInputSchema } from "@/lib/ai/schemas/prompt-schema";
import { approvePromptVersion } from "@/features/prompts/server/prompt-studio-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/prompts/[promptId]/approve">
) {
  try {
    const { campaignId, promptId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const parsed = approvePromptInputSchema.parse(body);
    const version = await approvePromptVersion(
      campaignId,
      workspaceScope,
      promptId,
      parsed.versionId
    );
    return apiSuccess({ version });
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/prompts/[promptId]/approve");
  }
}
