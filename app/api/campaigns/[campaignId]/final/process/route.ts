import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError, readOptionalJsonBody } from "@/lib/api-response";
import { processFinalQualificationSchema } from "@/features/final/schemas/final-qualification-schemas";
import { processFinalQualificationChunk } from "@/features/final/server/final-qualification-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/final/process">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const rawBody = await readOptionalJsonBody(request);
    const parsed = processFinalQualificationSchema.parse(rawBody);
    const status = await processFinalQualificationChunk({
      campaignId,
      workspaceId: workspaceScope,
      jobId: parsed.jobId,
      batchSize: parsed.batchSize,
    });
    return apiSuccess(status);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/final/process");
  }
}
