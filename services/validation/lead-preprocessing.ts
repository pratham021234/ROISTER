import type { HeaderMapping, LeadPreprocessingStatus } from "@/types";
import type { ParsedCsvRow } from "@/services/csv/csv-parser";
import {
  extractNormalizedLeadFields,
  type NormalizedLeadFields,
} from "@/services/csv/header-mapper";

const EMAIL_SYNTAX_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

/**
 * Normalizes an email address for syntax verification and duplicate comparison.
 */
export function normalizeEmailAddress(rawEmail: string | null | undefined): string | null {
  if (!rawEmail) return null;
  const trimmed = rawEmail.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Validates email syntax against practical RFC boundaries.
 */
export function isValidEmailSyntax(email: string): boolean {
  if (email.length > 254) return false;
  if (email.includes("..")) return false;
  const parts = email.split("@");
  if (parts.length !== 2) return false;
  const localPart = parts[0] ?? "";
  const domainPart = parts[1] ?? "";
  if (localPart.length === 0 || localPart.length > 64) return false;
  if (localPart.startsWith(".") || localPart.endsWith(".")) return false;
  if (domainPart.length > 253) return false;
  return EMAIL_SYNTAX_REGEX.test(email);
}

export interface PreprocessedLeadRecord {
  sourceRowNumber: number;
  originalData: Record<string, string>;
  normalizedData: NormalizedLeadFields;
  emailNormalized: string | null;
  preprocessingStatus: LeadPreprocessingStatus;
  rejectionReason: string | null;
}

export interface BatchPreprocessingSummary {
  records: PreprocessedLeadRecord[];
  blankEmailCount: number;
  malformedEmailCount: number;
  duplicateEmailCount: number;
  validCount: number;
}

/**
 * Runs deterministic email preprocessing checks (blank, malformed, duplicate) over a CSV batch.
 * Uses the caller-supplied seenEmails Set so deduplication holds across sequential batches.
 */
export function preprocessLeadBatch(
  rows: ParsedCsvRow[],
  headerMapping: HeaderMapping,
  seenEmails: Set<string>
): BatchPreprocessingSummary {
  const records: PreprocessedLeadRecord[] = [];
  let blankEmailCount = 0;
  let malformedEmailCount = 0;
  let duplicateEmailCount = 0;
  let validCount = 0;

  for (const row of rows) {
    const normalizedData = extractNormalizedLeadFields(row.originalData, headerMapping);
    const normalizedEmail = normalizeEmailAddress(normalizedData.email);

    let preprocessingStatus: LeadPreprocessingStatus;
    let rejectionReason: string | null = null;

    if (!normalizedEmail) {
      preprocessingStatus = "REJECTED_BLANK_EMAIL";
      rejectionReason = "Blank email address";
      blankEmailCount += 1;
    } else if (!isValidEmailSyntax(normalizedEmail)) {
      preprocessingStatus = "REJECTED_MALFORMED_EMAIL";
      rejectionReason = "Malformed email syntax";
      malformedEmailCount += 1;
    } else if (seenEmails.has(normalizedEmail)) {
      preprocessingStatus = "REJECTED_DUPLICATE_EMAIL";
      rejectionReason = "Duplicate email address within campaign import";
      duplicateEmailCount += 1;
    } else {
      seenEmails.add(normalizedEmail);
      preprocessingStatus = "VALID";
      validCount += 1;
    }

    records.push({
      sourceRowNumber: row.sourceRowNumber,
      originalData: row.originalData,
      normalizedData,
      emailNormalized: normalizedEmail,
      preprocessingStatus,
      rejectionReason,
    });
  }

  return {
    records,
    blankEmailCount,
    malformedEmailCount,
    duplicateEmailCount,
    validCount,
  };
}
