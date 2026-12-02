import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import {
  createPromptVersion,
  listPromptVersions,
} from "@/features/prompts/server/prompt-studio-service";

export async function GET(
  _request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/prompts/[promptId]/versions">
) {
  try {
    const { campaignId, promptId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const versions = await listPromptVersions(campaignId, workspaceScope, promptId);
    return apiSuccess({ versions });
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns/[campaignId]/prompts/[promptId]/versions");
  }
}

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/prompts/[promptId]/versions">
) {
  try {
    const { campaignId, promptId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const version = await createPromptVersion(campaignId, workspaceScope, promptId, body);
    return apiSuccess({ version }, 201);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/prompts/[promptId]/versions");
  }
}
