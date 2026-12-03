export const FINAL_QUALIFIED_CSV_HEADERS = [
  "lead_id",
  "cleaned_person_name",
  "original_person_name",
  "job_title",
  "cleaned_company_name",
  "original_company_name",
  "email",
  "company_domain",
  "company_fit_status",
  "company_fit_score",
  "title_fit_classification",
  "decision_maker_category",
  "personal_email_check",
  "domain_match_check",
  "company_prompt_version",
  "title_prompt_version",
  "qualified_at",
] as const;

export interface FinalQualifiedCsvRecord {
  leadId: string;
  cleanedPersonName: string | null;
  originalPersonName: string | null;
  evaluatedJobTitle: string;
  cleanedCompanyName: string | null;
  originalCompanyName: string | null;
  email: string;
  companyDomain: string | null;
  companyFitStatus: string;
  companyFitScore: number | null;
  titleFitClassification: string;
  matchedDecisionMakerCategory: string | null;
  personalEmailResult: string;
  domainMatchResult: string;
  companyPromptVersionNumber: number;
  titlePromptVersionNumber: number;
  qualifiedAt: Date | string | null;
}

const FORMULA_PREFIX_CHARS = new Set(["=", "+", "-", "@"]);

function isWhitespaceOrControlChar(char: string): boolean {
  const code = char.charCodeAt(0);
  // Matches ASCII C0/DEL control chars (0x00-0x1F, 0x7F) and all Unicode whitespace (\s).
  return code <= 0x1f || code === 0x7f || /\s/.test(char);
}

function isPotentialFormulaInjection(value: string): boolean {
  if (value.length === 0) return false;
  if (value[0] === "\t" || value[0] === "\r") {
    return true;
  }

  for (const char of value) {
    if (FORMULA_PREFIX_CHARS.has(char)) {
      return true;
    }
    if (!isWhitespaceOrControlChar(char)) {
      return false;
    }
  }

  return false;
}

/**
 * Neutralizes spreadsheet formula injection (CSV/DDE attacks) by prepending a single quote (')
 * whenever a cell begins with:
 * - =, +, -, or @
 * - Tab (\t) or carriage return (\r)
 * - Any leading sequence of whitespace or ASCII control characters (e.g. space + tab) followed by =, +, -, or @
 *
 * Strategy & limitations:
 * - Preserves original cell text after the leading quote guard and leaves non-empty internal punctuation
 *   (e.g. hyphens inside "Forceget - Powered by AI") untouched.
 * - Because our export schema's only numeric column (`companyFitScore`) is bounded to 0-100, legitimate
 *   exported scores are never altered, while any leading-minus value is conservatively treated as text.
 * - Leading-apostrophe escaping mitigates formula execution in Excel, LibreOffice Calc, and Google Sheets,
 *   but no CSV encoding can guarantee identical visual or parser behavior across every spreadsheet engine.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = String(value);
  if (str.length === 0) {
    return "";
  }
  if (isPotentialFormulaInjection(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Formats a single CSV cell with formula-injection protection and RFC 4180 quoting.
 */
export function formatCsvCell(value: unknown): string {
  const safe = sanitizeSpreadsheetCell(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Formats an array of cells as an RFC 4180 CRLF-terminated CSV row.
 */
export function formatCsvRow(cells: unknown[]): string {
  return `${cells.map(formatCsvCell).join(",")}\r\n`;
}

/**
 * Serializes a frozen final qualified lead record into a stable CSV row using
 * cleaned names in primary columns and preserved original names in secondary columns.
 */
export function formatQualifiedLeadCsvRow(record: FinalQualifiedCsvRecord): string {
  const qualifiedIso =
    record.qualifiedAt instanceof Date
      ? record.qualifiedAt.toISOString()
      : (record.qualifiedAt ?? "");

  return formatCsvRow([
    record.leadId,
    record.cleanedPersonName ?? record.originalPersonName ?? "",
    record.originalPersonName ?? "",
    record.evaluatedJobTitle,
    record.cleanedCompanyName ?? record.originalCompanyName ?? "",
    record.originalCompanyName ?? "",
    record.email,
    record.companyDomain ?? "",
    record.companyFitStatus,
    record.companyFitScore ?? "",
    record.titleFitClassification,
    record.matchedDecisionMakerCategory ?? "",
    record.personalEmailResult,
    record.domainMatchResult,
    `v${record.companyPromptVersionNumber}`,
    `v${record.titlePromptVersionNumber}`,
    qualifiedIso,
  ]);
}

/**
 * Builds an ASCII-safe downloadable CSV filename containing the campaign slug, UTC date, and job suffix.
 */
export function buildCsvExportFilename(params: {
  campaignName: string;
  jobId: string;
  exportedAt?: Date;
}): string {
  const slug = params.campaignName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const datePart = (params.exportedAt ?? new Date()).toISOString().slice(0, 10);
  const jobSuffix = params.jobId.replace(/[^a-zA-Z0-9_-]/g, "").slice(-8) || "run";
  return `roister-${slug || "campaign"}-qualified-${datePart}-${jobSuffix}.csv`;
}

/**
 * Creates a UTF-8 ReadableStream that pulls batches incrementally via cursor/page fetches
 * without holding thousands of exported records in memory at once.
 */
export function createPaginatedCsvStream<T>(params: {
  fetchNextBatch: (
    afterSequenceNumber: number
  ) => Promise<Array<{ sequenceNumber: number; row: T }>>;
  serializeRow: (row: T) => string;
}): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let lastSequence = 0;
  let headerSent = false;

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!headerSent) {
          headerSent = true;
          controller.enqueue(encoder.encode(formatCsvRow([...FINAL_QUALIFIED_CSV_HEADERS])));
          return;
        }

        const batch = await params.fetchNextBatch(lastSequence);
        if (batch.length === 0) {
          controller.close();
          return;
        }

        const chunkText = batch.map((entry) => params.serializeRow(entry.row)).join("");
        lastSequence = batch[batch.length - 1]!.sequenceNumber;
        controller.enqueue(encoder.encode(chunkText));
      } catch (err) {
        controller.error(err);
      }
    },
  });
}
