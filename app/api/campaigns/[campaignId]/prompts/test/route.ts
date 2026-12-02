import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { runPlaygroundTest } from "@/features/prompts/server/prompt-studio-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/prompts/test">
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

    const testRun = await runPlaygroundTest(campaignId, workspaceScope, body);
    return apiSuccess({ testRun });
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/prompts/test");
  }
}
