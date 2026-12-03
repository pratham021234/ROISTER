import crypto from "node:crypto";

const UNUSABLE_TITLE_PLACEHOLDERS = new Set([
  "",
  "n/a",
  "na",
  "none",
  "null",
  "nil",
  "unknown",
  "unspecified",
  "not available",
  "not provided",
  "-",
  "--",
  "---",
  ".",
  "tbd",
  "pending",
]);

const DEPARTMENT_HEADER_ALIASES = new Set([
  "department",
  "dept",
  "function",
  "job function",
  "functional area",
]);

export interface CleanedJobTitle {
  usable: boolean;
  originalTitle: string;
  evaluatedTitle: string;
  normalizedTitleKey: string;
}

/**
 * Cleans an imported job title and determines whether it is usable for Title Fit evaluation.
 * Blank or placeholder titles return usable=false so they are never silently qualified.
 */
export function cleanJobTitle(rawTitle: string | null | undefined): CleanedJobTitle {
  const originalTitle = typeof rawTitle === "string" ? rawTitle : "";
  const stripped = originalTitle
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const lower = stripped.toLowerCase();
  const hasAlphanumeric = /[a-z0-9]/i.test(stripped);
  const usable = Boolean(
    stripped.length > 0 && hasAlphanumeric && !UNUSABLE_TITLE_PLACEHOLDERS.has(lower)
  );

  return {
    usable,
    originalTitle: originalTitle.trim(),
    evaluatedTitle: stripped,
    normalizedTitleKey: usable ? lower : "",
  };
}

/**
 * Extracts optional contact department/function metadata from original CSV JSON data.
 */
export function extractDepartmentFromOriginalData(
  originalData: Record<string, unknown> | null | undefined
): string | null {
  if (!originalData) return null;
  for (const [key, value] of Object.entries(originalData)) {
    const normalizedKey = key.trim().toLowerCase().replace(/[_-]+/g, " ");
    if (DEPARTMENT_HEADER_ALIASES.has(normalizedKey) && typeof value === "string") {
      const cleaned = value.trim().replace(/\s+/g, " ");
      if (cleaned.length > 0 && !UNUSABLE_TITLE_PLACEHOLDERS.has(cleaned.toLowerCase())) {
        return cleaned;
      }
    }
  }
  return null;
}

/**
 * Builds a deterministic evaluation context hash for safe identical-title reuse
 * inside a locked TitleQualificationJob (same promptVersion, ICP snapshot, and campaign segment).
 */
export function buildTitleEvaluationContextKey(params: {
  normalizedTitleKey: string;
  department: string | null;
  companyIndustry: string | null;
}): string {
  const payload = JSON.stringify([
    params.normalizedTitleKey,
    params.department ? params.department.trim().toLowerCase() : "",
    params.companyIndustry ? params.companyIndustry.trim().toLowerCase() : "",
  ]);
  return crypto.createHash("sha256").update(payload).digest("hex").slice(0, 32);
}
