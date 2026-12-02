import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { APP_CONFIG } from "@/lib/config";
import { getDb } from "@/lib/db";
import { uploadFileTypeSchema } from "@/features/campaigns/schemas/campaign-schemas";
import { requireCampaignForWorkspace } from "@/features/campaigns/server/campaign-service";
import { CsvValidationError, validateCsvFileMetadata } from "@/services/csv/csv-parser";
import { extractIcpPdfText, validatePdfFileMetadata } from "@/services/pdf/pdf-extractor";
import { getStorageProvider } from "@/services/storage";

function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "upload";
  return base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "upload";
}

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/campaigns/[campaignId]/files">
) {
  try {
    const { campaignId } = await context.params;
    const { workspaceScope } = await requireWorkspaceContext();
    await requireCampaignForWorkspace(campaignId, workspaceScope);

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return apiError("INVALID_FORM_DATA", "Request must be multipart/form-data.", 400);
    }

    const rawFileType = formData.get("fileType");
    const fileType = uploadFileTypeSchema.parse(rawFileType);
    const uploaded = formData.get("file");

    if (!(uploaded instanceof File)) {
      return apiError("MISSING_FILE", "A file field is required.", 400);
    }

    const maxBytes =
      fileType === "LEADS_CSV"
        ? APP_CONFIG.processingDefaults.maxCsvUploadMb * 1024 * 1024
        : APP_CONFIG.processingDefaults.maxIcpPdfMb * 1024 * 1024;

    if (uploaded.size === 0) {
      return apiError("EMPTY_FILE", "The uploaded file is empty.", 422);
    }

    if (uploaded.size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      return apiError("FILE_TOO_LARGE", `File exceeds the ${maxMb} MB limit.`, 422);
    }

    const buffer = Buffer.from(await uploaded.arrayBuffer());
    const safeName = sanitizeFileName(uploaded.name);
    const storage = getStorageProvider();
    const db = getDb();

    if (fileType === "LEADS_CSV") {
      validateCsvFileMetadata({
        fileName: uploaded.name,
        mimeType: uploaded.type,
        buffer,
        maxSizeBytes: maxBytes,
      });

      const firstLine = buffer
        .subarray(0, Math.min(buffer.byteLength, 16384))
        .toString("utf8")
        .replace(/^\uFEFF/, "")
        .split(/\r?\n/)
        .find((line) => line.trim().length > 0);

      if (!firstLine) {
        throw new CsvValidationError("EMPTY_FILE", "The uploaded CSV file contains no headers.");
      }

      const storageKey = `campaigns/${campaignId}/csv/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;
      const stored = await storage.putObject({
        key: storageKey,
        buffer,
        contentType: uploaded.type || "text/csv",
      });

      const fileRecord = await db.$transaction(async (tx) => {
        await tx.campaignFile.updateMany({
          where: { campaignId, fileType: "LEADS_CSV", isActive: true },
          data: { isActive: false, uploadStatus: "REPLACED" },
        });

        return tx.campaignFile.create({
          data: {
            campaignId,
            fileType: "LEADS_CSV",
            originalFileName: uploaded.name,
            storageProvider: stored.provider,
            storageKey: stored.storageKey,
            mimeType: stored.mimeType,
            fileSize: stored.size,
            checksumSha256: stored.checksumSha256,
            uploadStatus: "UPLOADED",
            isActive: true,
          },
        });
      });

      return apiSuccess(
        {
          file: {
            id: fileRecord.id,
            fileType: fileRecord.fileType,
            originalFileName: fileRecord.originalFileName,
            fileSize: fileRecord.fileSize,
            mimeType: fileRecord.mimeType,
            storageProvider: fileRecord.storageProvider,
            uploadStatus: fileRecord.uploadStatus,
            createdAt: fileRecord.createdAt.toISOString(),
          },
        },
        201
      );
    }

    // ICP_PDF path: validate signature & extract readable text before persisting
    validatePdfFileMetadata({
      fileName: uploaded.name,
      mimeType: uploaded.type,
      buffer,
      maxSizeBytes: maxBytes,
    });

    const extraction = await extractIcpPdfText(buffer);
    const storageKey = `campaigns/${campaignId}/icp/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;
    const stored = await storage.putObject({
      key: storageKey,
      buffer,
      contentType: uploaded.type || "application/pdf",
    });

    const result = await db.$transaction(async (tx) => {
      await tx.campaignFile.updateMany({
        where: { campaignId, fileType: "ICP_PDF", isActive: true },
        data: { isActive: false, uploadStatus: "REPLACED" },
      });

      const fileRecord = await tx.campaignFile.create({
        data: {
          campaignId,
          fileType: "ICP_PDF",
          originalFileName: uploaded.name,
          storageProvider: stored.provider,
          storageKey: stored.storageKey,
          mimeType: stored.mimeType,
          fileSize: stored.size,
          checksumSha256: stored.checksumSha256,
          uploadStatus: "UPLOADED",
          isActive: true,
        },
      });

      const icpDocument = await tx.icpDocument.create({
        data: {
          campaignId,
          fileId: fileRecord.id,
          extractionStatus: extraction.status,
          extractedText: extraction.text,
          pageCount: extraction.pageCount,
          characterCount: extraction.characterCount,
          errorMessage: extraction.status === "NO_TEXT_OCR_REQUIRED" ? extraction.message : null,
          extractedAt: new Date(),
        },
      });

      return { fileRecord, icpDocument };
    });

    return apiSuccess(
      {
        file: {
          id: result.fileRecord.id,
          fileType: result.fileRecord.fileType,
          originalFileName: result.fileRecord.originalFileName,
          fileSize: result.fileRecord.fileSize,
          mimeType: result.fileRecord.mimeType,
          storageProvider: result.fileRecord.storageProvider,
          uploadStatus: result.fileRecord.uploadStatus,
          createdAt: result.fileRecord.createdAt.toISOString(),
        },
        extraction: {
          id: result.icpDocument.id,
          status: result.icpDocument.extractionStatus,
          pageCount: result.icpDocument.pageCount,
          characterCount: result.icpDocument.characterCount,
          extractedTextPreview: result.icpDocument.extractedText
            ? result.icpDocument.extractedText.slice(0, 1200)
            : null,
          errorMessage: result.icpDocument.errorMessage,
          message: extraction.message,
        },
      },
      201
    );
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns/[campaignId]/files");
  }
}
