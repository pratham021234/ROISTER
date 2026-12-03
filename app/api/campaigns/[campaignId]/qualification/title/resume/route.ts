import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError, readOptionalJsonBody } from "@/lib/api-response";
import { titleQualificationActionSchema } from "@/features/qualification/schemas/title-qualification-schemas";
import { resumeTitleQualificationJob } from "@/features/qualification/server/title-qualification-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/qualification/title/resume">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const rawBody = await readOptionalJsonBody(request);
    const parsed = titleQualificationActionSchema.parse(rawBody);
    const status = await resumeTitleQualificationJob(campaignId, workspaceScope, parsed.jobId);
    return apiSuccess(status);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/qualification/title/resume");
  }
}
