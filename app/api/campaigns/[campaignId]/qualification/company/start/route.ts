import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { startCompanyQualificationSchema } from "@/features/qualification/schemas/company-qualification-schemas";
import { startCompanyQualificationJob } from "@/features/qualification/server/company-qualification-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/qualification/company/start">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();

    let rawBody: unknown = {};
    const text = await request.text();
    if (text.trim().length > 0) {
      try {
        rawBody = JSON.parse(text);
      } catch {
        return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
      }
    }

    const parsed = startCompanyQualificationSchema.parse(rawBody);
    const status = await startCompanyQualificationJob(campaignId, workspaceScope, {
      batchSize: parsed.batchSize,
    });
    return apiSuccess(status, 201);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/qualification/company/start");
  }
}
