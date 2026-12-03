import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { getFinalFunnelSummary } from "@/features/final/server/final-qualification-service";

export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/final/summary">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const jobId = request.nextUrl.searchParams.get("jobId") ?? undefined;
    const funnel = await getFinalFunnelSummary(campaignId, workspaceScope, jobId);
    return apiSuccess({ funnel });
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns/[campaignId]/final/summary");
  }
}
