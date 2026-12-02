import type { HeaderMapping, NormalizedLeadField } from "@/types";

const FIELD_ALIASES: Record<NormalizedLeadField, readonly string[]> = {
  email: [
    "email",
    "email address",
    "e-mail",
    "work email",
    "business email",
    "contact email",
    "person email",
    "corporate email",
    "email_address",
    "work_email",
  ],
  firstName: ["first name", "firstname", "first", "given name", "first_name"],
  lastName: ["last name", "lastname", "last", "surname", "family name", "last_name"],
  fullName: ["full name", "fullname", "name", "contact name", "person name", "full_name"],
  jobTitle: [
    "job title",
    "jobtitle",
    "title",
    "role",
    "position",
    "headline",
    "job_title",
    "person title",
  ],
  companyName: [
    "company",
    "company name",
    "companyname",
    "organization",
    "account",
    "account name",
    "company_name",
    "organization_name",
  ],
  companyDomain: [
    "company domain",
    "domain",
    "website",
    "company website",
    "company url",
    "url",
    "web domain",
    "company_domain",
  ],
  companyDescription: [
    "company description",
    "description",
    "about",
    "company summary",
    "overview",
    "company_description",
  ],
  industry: ["industry", "sector", "vertical", "company industry"],
  employeeCount: [
    "employee count",
    "employees",
    "headcount",
    "company size",
    "size",
    "num employees",
    "employee_count",
  ],
  location: [
    "location",
    "city",
    "country",
    "region",
    "headquarters",
    "hq",
    "company location",
    "person location",
  ],
};

function normalizeHeaderKey(header: string): string {
  return header.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

/**
 * Resolves a mapping from normalized lead fields to incoming CSV header names.
 * Explicit caller mappings override auto-detected header aliases.
 */
export function resolveHeaderMapping(
  headers: string[],
  explicitMapping?: HeaderMapping
): HeaderMapping {
  const mapping: HeaderMapping = {};
  const headerLookup = new Map<string, string>();

  for (const header of headers) {
    const key = normalizeHeaderKey(header);
    if (key && !headerLookup.has(key)) {
      headerLookup.set(key, header);
    }
  }

  for (const [field, aliases] of Object.entries(FIELD_ALIASES) as Array<
    [NormalizedLeadField, readonly string[]]
  >) {
    const explicitHeader = explicitMapping?.[field];
    if (explicitHeader && headers.includes(explicitHeader)) {
      mapping[field] = explicitHeader;
      continue;
    }

    for (const alias of aliases) {
      const matched = headerLookup.get(alias);
      if (matched) {
        mapping[field] = matched;
        break;
      }
    }
  }

  return mapping;
}

export interface NormalizedLeadFields {
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  jobTitle: string | null;
  companyName: string | null;
  companyDomain: string | null;
  email: string | null;
  companyDescription: string | null;
  industry: string | null;
  employeeCount: string | null;
  location: string | null;
}

function readOptionalCell(
  record: Record<string, string>,
  headerName: string | undefined
): string | null {
  if (!headerName) return null;
  const raw = record[headerName];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Extracts normalized lead fields from an original CSV row using the resolved header mapping.
 * Missing or unmapped columns remain null without mutating originalData.
 */
export function extractNormalizedLeadFields(
  originalData: Record<string, string>,
  mapping: HeaderMapping
): NormalizedLeadFields {
  const firstName = readOptionalCell(originalData, mapping.firstName);
  const lastName = readOptionalCell(originalData, mapping.lastName);
  const explicitFullName = readOptionalCell(originalData, mapping.fullName);
  const derivedFullName =
    explicitFullName ?? ([firstName, lastName].filter(Boolean).join(" ").trim() || null);

  return {
    firstName,
    lastName,
    fullName: derivedFullName,
    jobTitle: readOptionalCell(originalData, mapping.jobTitle),
    companyName: readOptionalCell(originalData, mapping.companyName),
    companyDomain: readOptionalCell(originalData, mapping.companyDomain),
    email: readOptionalCell(originalData, mapping.email),
    companyDescription: readOptionalCell(originalData, mapping.companyDescription),
    industry: readOptionalCell(originalData, mapping.industry),
    employeeCount: readOptionalCell(originalData, mapping.employeeCount),
    location: readOptionalCell(originalData, mapping.location),
  };
}
