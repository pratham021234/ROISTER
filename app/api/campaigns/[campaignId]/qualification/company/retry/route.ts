import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { companyQualificationActionSchema } from "@/features/qualification/schemas/company-qualification-schemas";
import { retryFailedCompanyQualifications } from "@/features/qualification/server/company-qualification-service";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/qualification/company/retry">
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

    const parsed = companyQualificationActionSchema.parse(rawBody);
    const status = await retryFailedCompanyQualifications(campaignId, workspaceScope, parsed.jobId);
    return apiSuccess(status);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/qualification/company/retry");
  }
}
