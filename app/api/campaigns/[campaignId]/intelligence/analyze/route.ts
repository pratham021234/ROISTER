import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { analyzeCampaignIcp } from "@/features/intelligence/server/intelligence-service";

const analyzeOptionsSchema = z.object({
  force: z.boolean().optional(),
});

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/intelligence/analyze">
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

    const options = analyzeOptionsSchema.parse(rawBody);
    const result = await analyzeCampaignIcp(campaignId, workspaceScope, options);
    return apiSuccess(result);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/intelligence/analyze");
  }
}
