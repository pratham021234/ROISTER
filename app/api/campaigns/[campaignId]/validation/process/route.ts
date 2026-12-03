import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError, readOptionalJsonBody } from "@/lib/api-response";
import { processPostFitValidationSchema } from "@/features/validation/schemas/post-fit-validation-schemas";
import { processPostFitValidationChunk } from "@/features/validation/server/post-fit-validation-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/validation/process">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const rawBody = await readOptionalJsonBody(request);
    const parsed = processPostFitValidationSchema.parse(rawBody);
    const status = await processPostFitValidationChunk({
      campaignId,
      workspaceId: workspaceScope,
      jobId: parsed.jobId,
      batchSize: parsed.batchSize,
    });
    return apiSuccess(status);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/validation/process");
  }
}
