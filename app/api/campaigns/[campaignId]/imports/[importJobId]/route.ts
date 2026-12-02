import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { getDb } from "@/lib/db";
import { requireCampaignForWorkspace } from "@/features/campaigns/server/campaign-service";

export async function GET(
  _request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/imports/[importJobId]">
) {
  try {
    const { campaignId, importJobId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    await requireCampaignForWorkspace(campaignId, workspaceScope);

    const db = getDb();
    const importJob = await db.importJob.findFirst({
      where: { id: importJobId, campaignId },
      include: {
        batches: {
          orderBy: { batchNumber: "asc" },
          select: {
            id: true,
            batchNumber: true,
            startRow: true,
            endRow: true,
            rowCount: true,
            status: true,
            errorMessage: true,
            completedAt: true,
          },
        },
        rowErrors: {
          orderBy: { sourceRowNumber: "asc" },
          take: 50,
        },
        _count: {
          select: { rowErrors: true, leads: true },
        },
      },
    });

    if (!importJob) {
      return apiError("NOT_FOUND", "Import job not found.", 404);
    }

    return apiSuccess({ importJob });
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns/[campaignId]/imports/[importJobId]");
  }
}
