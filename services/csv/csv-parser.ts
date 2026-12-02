import { Readable } from "node:stream";
import { parse, type CsvError } from "csv-parse";
import { APP_CONFIG } from "@/lib/config";
import type { HeaderMapping } from "@/types";
import { resolveHeaderMapping } from "./header-mapper";

export class CsvValidationError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "CsvValidationError";
    this.code = code;
  }
}

const ALLOWED_CSV_MIME_TYPES = new Set([
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
  "text/plain",
  "application/octet-stream",
  "",
]);

export function validateCsvFileMetadata(params: {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  maxSizeBytes?: number;
}): void {
  const {
    fileName,
    mimeType,
    buffer,
    maxSizeBytes = APP_CONFIG.processingDefaults.maxCsvUploadMb * 1024 * 1024,
  } = params;

  const lowerName = fileName.trim().toLowerCase();
  if (!lowerName.endsWith(".csv")) {
    throw new CsvValidationError("INVALID_FILE_EXTENSION", "Only .csv files are accepted.");
  }

  const normalizedMime = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ALLOWED_CSV_MIME_TYPES.has(normalizedMime)) {
    throw new CsvValidationError(
      "INVALID_MIME_TYPE",
      `Unsupported CSV MIME type: ${mimeType || "unknown"}.`
    );
  }

  if (buffer.byteLength === 0) {
    throw new CsvValidationError("EMPTY_FILE", "The uploaded CSV file is empty.");
  }

  if (buffer.byteLength > maxSizeBytes) {
    const maxMb = Math.round(maxSizeBytes / (1024 * 1024));
    throw new CsvValidationError(
      "FILE_TOO_LARGE",
      `CSV file exceeds the ${maxMb} MB upload limit.`
    );
  }

  // Reject binary payloads (such as PDF/ZIP/executables renamed to .csv)
  const sample = buffer.subarray(0, Math.min(buffer.byteLength, 4096));
  if (sample.includes(0)) {
    throw new CsvValidationError(
      "BINARY_CONTENT",
      "The uploaded file appears to contain binary data rather than UTF-8 CSV text."
    );
  }

  const textSample = sample
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .trim();
  if (!textSample) {
    throw new CsvValidationError("EMPTY_FILE", "The uploaded CSV file contains no data.");
  }
}

export interface ParsedCsvRow {
  sourceRowNumber: number;
  originalData: Record<string, string>;
}

export interface ParsedCsvRowError {
  sourceRowNumber: number;
  errorCode: string;
  errorMessage: string;
  originalRow: string | null;
}

export interface CsvBatchPayload {
  batchNumber: number;
  startRow: number;
  endRow: number;
  rows: ParsedCsvRow[];
  rowErrors: ParsedCsvRowError[];
}

export interface StreamCsvBatchesOptions {
  batchSize?: number;
  explicitMapping?: HeaderMapping;
  onHeaders?: (headers: string[], resolvedMapping: HeaderMapping) => Promise<void> | void;
  onBatch: (batch: CsvBatchPayload) => Promise<void>;
}

export interface StreamCsvResult {
  headers: string[];
  headerMapping: HeaderMapping;
  totalDataRows: number;
  totalRowErrors: number;
  totalBatches: number;
}

function makeUniqueHeaders(rawHeaders: string[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((raw, index) => {
    const cleaned = raw.trim() || `column_${index + 1}`;
    const count = seen.get(cleaned) ?? 0;
    seen.set(cleaned, count + 1);
    return count === 0 ? cleaned : `${cleaned}_${count + 1}`;
  });
}

function rowArrayToRecord(headers: string[], values: string[]): Record<string, string> {
  const record: Record<string, string> = {};
  for (let i = 0; i < headers.length; i++) {
    const header = headers[i];
    if (header) {
      record[header] = values[i] ?? "";
    }
  }
  return record;
}

interface RecordWithInfo {
  record: string[];
  info: {
    lines: number;
    records: number;
  };
}

/**
 * Streams a CSV Readable stream in bounded batches without buffering the full dataset in memory.
 * Captures row-level parse errors individually so valid rows continue processing,
 * and halts immediately if a batch persistence callback throws.
 */
export async function streamCsvInBatches(
  input: Readable | Buffer | string,
  options: StreamCsvBatchesOptions
): Promise<StreamCsvResult> {
  const batchSize = Math.max(
    1,
    options.batchSize ?? APP_CONFIG.processingDefaults.csvChunkSizeRows
  );

  const sourceStream =
    typeof input === "string" || Buffer.isBuffer(input) ? Readable.from([input]) : input;

  const parser = parse({
    bom: true,
    columns: false,
    info: true,
    skip_empty_lines: true,
    skip_records_with_error: true,
    relax_quotes: false,
    trim: false,
  });

  let headers: string[] | null = null;
  let headerMapping: HeaderMapping = {};
  let totalDataRows = 0;
  let totalRowErrors = 0;
  let batchNumber = 0;

  let pendingRows: ParsedCsvRow[] = [];
  let pendingErrors: ParsedCsvRowError[] = [];
  const skipErrorQueue: ParsedCsvRowError[] = [];
  let headerError: CsvValidationError | null = null;

  const flushBatch = async () => {
    if (pendingRows.length === 0 && pendingErrors.length === 0) return;

    batchNumber += 1;
    const allRowNumbers = [
      ...pendingRows.map((r) => r.sourceRowNumber),
      ...pendingErrors.map((e) => e.sourceRowNumber),
    ];
    const startRow = Math.min(...allRowNumbers);
    const endRow = Math.max(...allRowNumbers);

    const payload: CsvBatchPayload = {
      batchNumber,
      startRow,
      endRow,
      rows: pendingRows,
      rowErrors: pendingErrors,
    };

    pendingRows = [];
    pendingErrors = [];
    await options.onBatch(payload);
  };

  const drainSkipErrorsBefore = async (beforeLineNumber: number) => {
    while (skipErrorQueue.length > 0 && skipErrorQueue[0]!.sourceRowNumber < beforeLineNumber) {
      const nextErr = skipErrorQueue.shift()!;
      pendingErrors.push(nextErr);
      if (pendingRows.length + pendingErrors.length >= batchSize) {
        await flushBatch();
      }
    }
  };

  parser.on("skip", (err: CsvError, rawText?: unknown) => {
    const errLines = typeof err["lines"] === "number" ? err["lines"] : undefined;
    const rowNumber =
      errLines && errLines > 0 ? errLines : parser.info.lines > 0 ? parser.info.lines : 1;

    if (rowNumber === 1) {
      headerError = new CsvValidationError(
        err.code || "MALFORMED_HEADER",
        `Malformed CSV header row: ${err.message}`
      );
      parser.destroy(headerError);
      return;
    }

    totalDataRows += 1;
    totalRowErrors += 1;

    skipErrorQueue.push({
      sourceRowNumber: rowNumber,
      errorCode: err.code || "CSV_ROW_PARSE_ERROR",
      errorMessage: err.message,
      originalRow: typeof rawText === "string" ? rawText : null,
    });
  });

  sourceStream.pipe(parser);

  try {
    for await (const rawItem of parser) {
      const { record, info } = rawItem as unknown as RecordWithInfo;

      if (!headers) {
        const hasAnyHeaderName = record.some((cell) => cell.trim().length > 0);
        if (record.length === 0 || !hasAnyHeaderName) {
          throw new CsvValidationError(
            "MISSING_HEADERS",
            "CSV header row is missing or contains only empty column names."
          );
        }

        headers = makeUniqueHeaders(record);
        headerMapping = resolveHeaderMapping(headers, options.explicitMapping);

        if (options.onHeaders) {
          await options.onHeaders(headers, headerMapping);
        }
        continue;
      }

      const rowNumber = info.lines;
      await drainSkipErrorsBefore(rowNumber);

      totalDataRows += 1;

      if (record.length !== headers.length) {
        totalRowErrors += 1;
        pendingErrors.push({
          sourceRowNumber: rowNumber,
          errorCode: "CSV_COLUMN_COUNT_MISMATCH",
          errorMessage: `Expected ${headers.length} columns but found ${record.length}.`,
          originalRow: JSON.stringify(record),
        });
      } else {
        pendingRows.push({
          sourceRowNumber: rowNumber,
          originalData: rowArrayToRecord(headers, record),
        });
      }

      if (pendingRows.length + pendingErrors.length >= batchSize) {
        await flushBatch();
      }
    }

    if (headerError) {
      throw headerError;
    }

    await drainSkipErrorsBefore(Number.MAX_SAFE_INTEGER);
    await flushBatch();
  } finally {
    if (!parser.destroyed) {
      parser.destroy();
    }
    if (!sourceStream.destroyed) {
      sourceStream.destroy();
    }
  }

  if (!headers) {
    throw new CsvValidationError("EMPTY_FILE", "The uploaded CSV file contains no header row.");
  }

  if (totalDataRows === 0) {
    throw new CsvValidationError(
      "NO_DATA_ROWS",
      "The CSV file contains headers but no lead rows to import."
    );
  }

  return {
    headers,
    headerMapping,
    totalDataRows,
    totalRowErrors,
    totalBatches: batchNumber,
  };
}
