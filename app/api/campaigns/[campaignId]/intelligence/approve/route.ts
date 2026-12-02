import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { approveCampaignIcp } from "@/features/intelligence/server/intelligence-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/intelligence/approve">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();

    let profilePayload: unknown = undefined;
    const text = await request.text();
    if (text.trim().length > 0) {
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
      }

      if (typeof body === "object" && body !== null && "profile" in body) {
        profilePayload = (body as { profile: unknown }).profile;
      } else {
        profilePayload = body;
      }
    }

    const state = await approveCampaignIcp(campaignId, workspaceScope, profilePayload);
    return apiSuccess(state);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/intelligence/approve");
  }
}
