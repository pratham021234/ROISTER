import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { leadsQuerySchema } from "@/features/campaigns/schemas/campaign-schemas";
import { listCampaignLeads } from "@/features/campaigns/server/campaign-service";

export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/leads">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();

    const searchParams = request.nextUrl.searchParams;
    const query = leadsQuerySchema.parse({
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      search: searchParams.get("search") ?? undefined,
    });

    const result = await listCampaignLeads({
      campaignId,
      workspaceId: workspaceScope,
      page: query.page,
      pageSize: query.pageSize,
      status: query.status,
      search: query.search,
    });

    return apiSuccess(result);
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns/[campaignId]/leads");
  }
}
