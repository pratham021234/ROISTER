import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { getCampaignPromptStudio } from "@/features/prompts/server/prompt-studio-service";

export async function GET(
  _request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/prompts">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const state = await getCampaignPromptStudio(campaignId, workspaceScope);
    return apiSuccess(state);
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns/[campaignId]/prompts");
  }
}
