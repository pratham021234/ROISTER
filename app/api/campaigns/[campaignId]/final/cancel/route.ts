import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError, readOptionalJsonBody } from "@/lib/api-response";
import { finalQualificationActionSchema } from "@/features/final/schemas/final-qualification-schemas";
import { cancelFinalQualificationJob } from "@/features/final/server/final-qualification-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/final/cancel">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const rawBody = await readOptionalJsonBody(request);
    const parsed = finalQualificationActionSchema.parse(rawBody);
    const status = await cancelFinalQualificationJob(campaignId, workspaceScope, parsed.jobId);
    return apiSuccess(status);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/final/cancel");
  }
}
