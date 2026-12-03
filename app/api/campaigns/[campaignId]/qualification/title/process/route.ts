import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError, readOptionalJsonBody } from "@/lib/api-response";
import { processTitleQualificationSchema } from "@/features/qualification/schemas/title-qualification-schemas";
import { processTitleQualificationChunk } from "@/features/qualification/server/title-qualification-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/qualification/title/process">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const rawBody = await readOptionalJsonBody(request);
    const parsed = processTitleQualificationSchema.parse(rawBody);
    const status = await processTitleQualificationChunk({
      campaignId,
      workspaceId: workspaceScope,
      jobId: parsed.jobId,
      batchSize: parsed.batchSize,
    });
    return apiSuccess(status);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/qualification/title/process");
  }
}
