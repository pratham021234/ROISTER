import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { getCampaignLeadDecisionDetail } from "@/features/campaigns/server/campaign-service";

export async function GET(
  _request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/leads/[leadId]">
) {
  try {
    const { campaignId, leadId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();

    const lead = await getCampaignLeadDecisionDetail({
      campaignId,
      workspaceId: workspaceScope,
      leadId,
    });

    return apiSuccess({ lead });
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns/[campaignId]/leads/[leadId]");
  }
}
