import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError, readOptionalJsonBody } from "@/lib/api-response";
import { startTitleQualificationSchema } from "@/features/qualification/schemas/title-qualification-schemas";
import { startTitleQualificationJob } from "@/features/qualification/server/title-qualification-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/qualification/title/start">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const rawBody = await readOptionalJsonBody(request);
    const parsed = startTitleQualificationSchema.parse(rawBody);
    const status = await startTitleQualificationJob(campaignId, workspaceScope, {
      batchSize: parsed.batchSize,
    });
    return apiSuccess(status, 201);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/qualification/title/start");
  }
}
