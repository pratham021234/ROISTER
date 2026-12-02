import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import {
  getCampaignIntelligence,
  saveCampaignIcpDraft,
} from "@/features/intelligence/server/intelligence-service";

export async function GET(
  _request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/intelligence">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const state = await getCampaignIntelligence(campaignId, workspaceScope);
    return apiSuccess(state);
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns/[campaignId]/intelligence");
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/intelligence">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const profilePayload =
      typeof body === "object" && body !== null && "profile" in body
        ? (body as { profile: unknown }).profile
        : body;

    const state = await saveCampaignIcpDraft(campaignId, workspaceScope, profilePayload);
    return apiSuccess(state);
  } catch (err) {
    return handleApiError(err, "PATCH /api/campaigns/[campaignId]/intelligence");
  }
}
