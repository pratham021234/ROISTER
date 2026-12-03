import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError, readOptionalJsonBody } from "@/lib/api-response";
import { startPostFitValidationSchema } from "@/features/validation/schemas/post-fit-validation-schemas";
import { startPostFitValidationJob } from "@/features/validation/server/post-fit-validation-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/validation/start">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const rawBody = await readOptionalJsonBody(request);
    const parsed = startPostFitValidationSchema.parse(rawBody);
    const status = await startPostFitValidationJob(campaignId, workspaceScope, {
      batchSize: parsed.batchSize,
    });
    return apiSuccess(status, 201);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/validation/start");
  }
}
