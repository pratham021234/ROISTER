import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-response";
import { postFitValidationResultsQuerySchema } from "@/features/validation/schemas/post-fit-validation-schemas";
import { listPostFitValidationResults } from "@/features/validation/server/post-fit-validation-service";

export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/validation/results">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const searchParams = request.nextUrl.searchParams;

    const query = postFitValidationResultsQuerySchema.parse({
      jobId: searchParams.get("jobId") ?? undefined,
      filter: searchParams.get("filter") ?? undefined,
      search: searchParams.get("search") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
    });

    const result = await listPostFitValidationResults({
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
    return handleApiError(err, "GET /api/campaigns/[campaignId]/validation/results");
  }
}
