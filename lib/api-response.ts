import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { formatZodErrors } from "./validation";
import {
  CampaignNotFoundError,
  LeadNotFoundError,
} from "@/features/campaigns/server/campaign-service";
import {
  IcpApprovalError,
  IcpMissingDocumentError,
} from "@/features/intelligence/server/intelligence-service";
import {
  PromptGenerationPrerequisiteError,
  PromptImmutableError,
  PromptNotFoundError,
} from "@/features/prompts/server/prompt-studio-service";
import {
  QualificationJobConflictError,
  QualificationNotFoundError,
  QualificationPrerequisiteError,
} from "@/features/qualification/server/company-qualification-service";
import { GeminiServiceError } from "@/lib/ai/gemini-client";
import { CsvValidationError } from "@/services/csv/csv-parser";
import { PdfValidationError } from "@/services/pdf/pdf-extractor";
import { ImportConcurrencyError, ImportNotFoundError } from "@/services/imports/import-runner";
import { StorageConfigurationError } from "@/services/storage";

export class InvalidJsonBodyError extends Error {
  constructor(message = "Request body must be valid JSON.") {
    super(message);
    this.name = "InvalidJsonBodyError";
  }
}

export async function readOptionalJsonBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.trim().length === 0) {
    return {};
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new InvalidJsonBodyError();
  }
}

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
 * Maps domain, validation, and AI provider exceptions into safe HTTP responses.
 */
export function handleApiError(err: unknown, context: string) {
  if (err instanceof InvalidJsonBodyError) {
    return apiError("INVALID_JSON", err.message, 400);
  }

  if (err instanceof ZodError) {
    return apiError("VALIDATION_ERROR", "Request validation failed.", 400, formatZodErrors(err));
  }

  if (
    err instanceof CampaignNotFoundError ||
    err instanceof LeadNotFoundError ||
    err instanceof ImportNotFoundError ||
    err instanceof PromptNotFoundError ||
    err instanceof QualificationNotFoundError
  ) {
    return apiError("NOT_FOUND", err.message, 404);
  }

  if (
    err instanceof ImportConcurrencyError ||
    err instanceof PromptImmutableError ||
    err instanceof QualificationJobConflictError
  ) {
    return apiError("CONFLICT", err.message, 409);
  }

  if (err instanceof CsvValidationError || err instanceof PdfValidationError) {
    return apiError(err.code, err.message, 422);
  }

  if (
    err instanceof IcpMissingDocumentError ||
    err instanceof PromptGenerationPrerequisiteError ||
    err instanceof QualificationPrerequisiteError
  ) {
    return apiError("PRECONDITION_FAILED", err.message, 422);
  }

  if (err instanceof IcpApprovalError) {
    return apiError("ICP_APPROVAL_INCOMPLETE", err.message, 422, {
      requirements: err.missingRequirements.join(" "),
    });
  }

  if (err instanceof GeminiServiceError) {
    const statusMap: Record<GeminiServiceError["code"], number> = {
      AI_NOT_CONFIGURED: 503,
      AI_TIMEOUT: 504,
      AI_RATE_LIMITED: 429,
      AI_QUOTA_EXHAUSTED: 429,
      AI_PROVIDER_ERROR: 502,
      AI_INVALID_RESPONSE: 502,
      AI_SCHEMA_VALIDATION_FAILED: 502,
    };
    return apiError(err.code, err.message, statusMap[err.code]);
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
