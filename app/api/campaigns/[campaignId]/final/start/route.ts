import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError, readOptionalJsonBody } from "@/lib/api-response";
import { startFinalQualificationSchema } from "@/features/final/schemas/final-qualification-schemas";
import { startFinalQualificationJob } from "@/features/final/server/final-qualification-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/final/start">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const rawBody = await readOptionalJsonBody(request);
    const parsed = startFinalQualificationSchema.parse(rawBody);
    const status = await startFinalQualificationJob(campaignId, workspaceScope, {
      batchSize: parsed.batchSize,
    });
    return apiSuccess(status, 201);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/final/start");
  }
}
