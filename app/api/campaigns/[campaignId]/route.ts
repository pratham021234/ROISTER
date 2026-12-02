import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { getCampaignDetailRecord } from "@/features/campaigns/server/campaign-service";

export async function GET(
  _request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const campaign = await getCampaignDetailRecord(campaignId, workspaceScope);
    return apiSuccess({ campaign });
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns/[campaignId]");
  }
}
