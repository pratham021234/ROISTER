import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { getDb } from "@/lib/db";
import { startImportSchema } from "@/features/campaigns/schemas/campaign-schemas";
import {
  createPendingImportJob,
  requireCampaignForWorkspace,
} from "@/features/campaigns/server/campaign-service";
import { executeImportJobById } from "@/services/imports/import-runner";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/imports">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    await requireCampaignForWorkspace(campaignId, workspaceScope);

    let rawBody: unknown = {};
    const textBody = await request.text();
    if (textBody.trim().length > 0) {
      try {
        rawBody = JSON.parse(textBody);
      } catch {
        return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
      }
    }

    const input = startImportSchema.parse(rawBody);
    const db = getDb();

    let importJobId = input.importJobId;

    if (importJobId) {
      const existingJob = await db.importJob.findFirst({
        where: { id: importJobId, campaignId },
      });
      if (!existingJob) {
        return apiError("NOT_FOUND", "Import job not found for this campaign.", 404);
      }
      if (existingJob.status === "COMPLETED") {
        return apiSuccess({ importJob: existingJob, alreadyCompleted: true });
      }
    } else {
      const targetFile = input.fileId
        ? await db.campaignFile.findFirst({
            where: { id: input.fileId, campaignId, fileType: "LEADS_CSV" },
          })
        : await db.campaignFile.findFirst({
            where: { campaignId, fileType: "LEADS_CSV", isActive: true },
            orderBy: { createdAt: "desc" },
          });

      if (!targetFile) {
        return apiError(
          "MISSING_CSV_FILE",
          "Upload a leads CSV file before starting an import.",
          400
        );
      }

      const activeRunning = await db.importJob.findFirst({
        where: {
          campaignId,
          status: "RUNNING",
          lockExpiresAt: { gt: new Date() },
        },
      });
      if (activeRunning) {
        return apiError("CONFLICT", "An import job is already running for this campaign.", 409);
      }

      const createdJob = await createPendingImportJob({
        campaignId,
        fileId: targetFile.id,
        batchSize: input.batchSize,
        headerMapping: input.headerMapping,
      });
      importJobId = createdJob.id;
    }

    const execution = await executeImportJobById(importJobId);
    const updatedJob = await db.importJob.findUnique({
      where: { id: importJobId },
      include: {
        rowErrors: {
          orderBy: { sourceRowNumber: "asc" },
          take: 15,
        },
        _count: {
          select: { rowErrors: true },
        },
      },
    });

    return apiSuccess(
      {
        importJob: updatedJob,
        execution,
      },
      200
    );
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/imports");
  }
}
