import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { processCompanyQualificationSchema } from "@/features/qualification/schemas/company-qualification-schemas";
import { processCompanyQualificationChunk } from "@/features/qualification/server/company-qualification-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/qualification/company/process">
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

    const parsed = processCompanyQualificationSchema.parse(rawBody);
    const status = await processCompanyQualificationChunk({
      campaignId,
      workspaceId: workspaceScope,
      jobId: parsed.jobId,
      batchSize: parsed.batchSize,
    });
    return apiSuccess(status);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/qualification/company/process");
  }
}
