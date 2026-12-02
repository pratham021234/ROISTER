import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { companyQualificationResultsQuerySchema } from "@/features/qualification/schemas/company-qualification-schemas";
import { listCompanyQualificationResults } from "@/features/qualification/server/company-qualification-service";

export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/qualification/company/results">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const searchParams = request.nextUrl.searchParams;

    const query = companyQualificationResultsQuerySchema.parse({
      jobId: searchParams.get("jobId") ?? undefined,
      filter: searchParams.get("filter") ?? undefined,
      search: searchParams.get("search") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
    });

    const result = await listCompanyQualificationResults({
      campaignId,
      workspaceId: workspaceScope,
      jobId: query.jobId,
      filter: query.filter,
      search: query.search,
      page: query.page,
      pageSize: query.pageSize,
    });

    return apiSuccess(result);
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns/[campaignId]/qualification/company/results");
  }
}
