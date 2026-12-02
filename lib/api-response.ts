import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { formatZodErrors } from "./validation";
import { CampaignNotFoundError } from "@/features/campaigns/server/campaign-service";
import { CsvValidationError } from "@/services/csv/csv-parser";
import { PdfValidationError } from "@/services/pdf/pdf-extractor";
import { ImportConcurrencyError, ImportNotFoundError } from "@/services/imports/import-runner";
import { StorageConfigurationError } from "@/services/storage";

export function apiSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function apiError(
  code: string,
  message: string,
  status = 400,
  fieldErrors?: Record<string, string>
) {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message,
        ...(fieldErrors ? { fieldErrors } : {}),
      },
    },
    { status }
  );
}

/**
 * Maps domain and validation exceptions into safe, consistent HTTP error responses.
 */
export function handleApiError(err: unknown, context: string) {
  if (err instanceof ZodError) {
    return apiError("VALIDATION_ERROR", "Request validation failed.", 400, formatZodErrors(err));
  }

  if (err instanceof CampaignNotFoundError || err instanceof ImportNotFoundError) {
    return apiError("NOT_FOUND", err.message, 404);
  }

  if (err instanceof ImportConcurrencyError) {
    return apiError("CONFLICT", err.message, 409);
  }

  if (err instanceof CsvValidationError || err instanceof PdfValidationError) {
    return apiError(err.code, err.message, 422);
  }

  if (err instanceof StorageConfigurationError) {
    return apiError("STORAGE_NOT_CONFIGURED", err.message, 503);
  }

  if (err instanceof Error && err.message.includes("DATABASE_URL is not configured")) {
    return apiError(
      "DATABASE_NOT_CONFIGURED",
      "PostgreSQL database is not configured. Add DATABASE_URL to enable persistence.",
      503
    );
  }

  console.error(`[API Error] ${context}:`, err instanceof Error ? err.message : err);
  return apiError("INTERNAL_ERROR", "An unexpected server error occurred.", 500);
}
