import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError, readOptionalJsonBody } from "@/lib/api-response";
import { postFitValidationActionSchema } from "@/features/validation/schemas/post-fit-validation-schemas";
import { retryFailedPostFitValidations } from "@/features/validation/server/post-fit-validation-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/validation/retry">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const rawBody = await readOptionalJsonBody(request);
    const parsed = postFitValidationActionSchema.parse(rawBody);
    const status = await retryFailedPostFitValidations(campaignId, workspaceScope, parsed.jobId);
    return apiSuccess(status);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/validation/retry");
  }
}
