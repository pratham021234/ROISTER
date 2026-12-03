import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { handleApiError } from "@/lib/api-response";
import { exportFinalQualifiedLeadsCsvStream } from "@/features/final/server/final-qualification-service";

export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/final/export">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    const jobId = request.nextUrl.searchParams.get("jobId") ?? undefined;

    const { filename, stream } = await exportFinalQualifiedLeadsCsvStream({
      campaignId,
      workspaceId: workspaceScope,
      jobId,
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns/[campaignId]/final/export");
  }
}
