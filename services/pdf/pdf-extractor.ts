import { extractText } from "unpdf";
import { APP_CONFIG } from "@/lib/config";
import type { IcpExtractionStatus } from "@/types";

export class PdfValidationError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PdfValidationError";
    this.code = code;
  }
}

const ALLOWED_PDF_MIME_TYPES = new Set(["application/pdf", "application/x-pdf", ""]);

/**
 * Validates ICP PDF file extension, MIME type, size limit, and %PDF- signature bytes.
 */
export function validatePdfFileMetadata(params: {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  maxSizeBytes?: number;
}): void {
  const {
    fileName,
    mimeType,
    buffer,
    maxSizeBytes = APP_CONFIG.processingDefaults.maxIcpPdfMb * 1024 * 1024,
  } = params;

  const lowerName = fileName.trim().toLowerCase();
  if (!lowerName.endsWith(".pdf")) {
    throw new PdfValidationError("INVALID_FILE_EXTENSION", "Only .pdf files are accepted.");
  }

  const normalizedMime = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ALLOWED_PDF_MIME_TYPES.has(normalizedMime)) {
    throw new PdfValidationError(
      "INVALID_MIME_TYPE",
      `Unsupported PDF MIME type: ${mimeType || "unknown"}.`
    );
  }

  if (buffer.byteLength === 0) {
    throw new PdfValidationError("EMPTY_FILE", "The uploaded PDF file is empty.");
  }

  if (buffer.byteLength > maxSizeBytes) {
    const maxMb = Math.round(maxSizeBytes / (1024 * 1024));
    throw new PdfValidationError(
      "FILE_TOO_LARGE",
      `PDF file exceeds the ${maxMb} MB upload limit.`
    );
  }

  const signature = buffer.subarray(0, 5).toString("ascii");
  if (signature !== "%PDF-") {
    throw new PdfValidationError(
      "INVALID_PDF_SIGNATURE",
      "The file does not contain a valid PDF signature (%PDF-)."
    );
  }
}

export interface PdfTextExtractionResult {
  status: Extract<IcpExtractionStatus, "EXTRACTED" | "NO_TEXT_OCR_REQUIRED">;
  text: string | null;
  pageCount: number;
  characterCount: number;
  message: string;
}

/**
 * Extracts readable text from a validated PDF buffer.
 * Throws PdfValidationError if the PDF structure is corrupted.
 * Returns NO_TEXT_OCR_REQUIRED when the PDF parses cleanly but yields no extractable text.
 */
export async function extractIcpPdfText(buffer: Buffer): Promise<PdfTextExtractionResult> {
  let totalPages = 0;
  let rawText = "";

  try {
    const result = await extractText(new Uint8Array(buffer), { mergePages: true });
    totalPages = result.totalPages;
    rawText = typeof result.text === "string" ? result.text : "";
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : "Unknown PDF parsing failure";
    throw new PdfValidationError(
      "CORRUPTED_PDF",
      `Unable to parse the PDF document (${detail}). Please upload a valid, non-corrupted PDF.`
    );
  }

  if (totalPages <= 0) {
    throw new PdfValidationError("CORRUPTED_PDF", "The PDF document contains zero readable pages.");
  }

  const normalizedText = rawText
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .trim();

  if (normalizedText.length === 0) {
    return {
      status: "NO_TEXT_OCR_REQUIRED",
      text: null,
      pageCount: totalPages,
      characterCount: 0,
      message:
        "No extractable text was found in this PDF. It appears to be scanned or image-only, and OCR is not currently supported.",
    };
  }

  return {
    status: "EXTRACTED",
    text: normalizedText,
    pageCount: totalPages,
    characterCount: normalizedText.length,
    message: `Extracted ${normalizedText.length.toLocaleString()} characters across ${totalPages} page${totalPages === 1 ? "" : "s"}.`,
  };
}
