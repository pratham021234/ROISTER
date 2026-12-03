import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { getTitleQualificationResultDetail } from "@/features/qualification/server/title-qualification-service";

export async function GET(
  _request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/qualification/title/results/[resultId]">
) {
  try {
    const { campaignId, resultId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const result = await getTitleQualificationResultDetail(campaignId, workspaceScope, resultId);
    return apiSuccess({ result });
  } catch (err) {
    return handleApiError(
      err,
      "GET /api/campaigns/[campaignId]/qualification/title/results/[resultId]"
    );
  }
}
