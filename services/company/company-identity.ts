const DOMAIN_LABEL_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

const REVENUE_HEADER_ALIASES = new Set([
  "revenue",
  "annual revenue",
  "company revenue",
  "estimated revenue",
  "arr",
  "annual_revenue",
  "company_revenue",
]);

/**
 * Normalizes a raw domain or website URL to a lowercase bare hostname without www.
 * Returns null if the input is blank or does not parse as a valid domain.
 */
export function normalizeCompanyDomain(rawDomain: string | null | undefined): string | null {
  if (!rawDomain) return null;
  let candidate = rawDomain.trim().toLowerCase();
  if (!candidate) return null;

  // Strip protocol if missing URL parsing fails or use URL when possible
  if (!candidate.includes("://")) {
    candidate = `https://${candidate}`;
  }

  let hostname = "";
  try {
    const parsed = new URL(candidate);
    hostname = parsed.hostname.toLowerCase();
  } catch {
    hostname =
      rawDomain
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .split(/[/?#:]/)[0] ?? "";
  }

  hostname = hostname.replace(/^www\./, "").replace(/\.+$/, "");
  if (!hostname || hostname.length > 253) return null;
  if (!DOMAIN_LABEL_REGEX.test(hostname)) return null;

  return hostname;
}

/**
 * Normalizes company name by trimming and collapsing whitespace and case only.
 * Intentionally avoids aggressive legal-suffix stripping so similar company names are not falsely merged.
 */
export function normalizeCompanyName(rawName: string | null | undefined): string | null {
  if (!rawName) return null;
  const normalized = rawName.trim().toLowerCase().replace(/\s+/g, " ");
  return normalized.length > 0 ? normalized : null;
}

/**
 * Extracts a revenue string from dynamic CSV originalData if present.
 */
export function extractRevenueFromOriginalData(
  originalData: Record<string, unknown> | null | undefined
): string | null {
  if (!originalData) return null;
  for (const [key, value] of Object.entries(originalData)) {
    const normalizedKey = key.trim().toLowerCase().replace(/[_-]+/g, " ");
    if (REVENUE_HEADER_ALIASES.has(normalizedKey) && typeof value === "string") {
      const cleaned = value.trim();
      if (cleaned.length > 0) return cleaned;
    }
  }
  return null;
}

/**
 * Builds a deterministic company identity key.
 * Uses normalized domain as primary identity; falls back to exact normalized name when domain is absent,
 * or an isolated lead-scoped key when both are missing.
 */
export function buildCompanyIdentityKey(params: {
  normalizedDomain: string | null;
  normalizedName: string | null;
  fallbackLeadId: string;
}): string {
  if (params.normalizedDomain) {
    return `domain:${params.normalizedDomain}`;
  }
  if (params.normalizedName) {
    return `name:${params.normalizedName}`;
  }
  return `lead:${params.fallbackLeadId}`;
}

export interface CompanyLeadSource {
  id: string;
  companyName: string | null;
  companyDomain: string | null;
  companyDescription: string | null;
  industry: string | null;
  employeeCount: string | null;
  location: string | null;
  originalData: Record<string, unknown>;
}

export interface DeduplicatedCompany {
  identityKey: string;
  normalizedName: string | null;
  normalizedDomain: string | null;
  originalName: string | null;
  originalDomain: string | null;
  industry: string | null;
  employeeCount: string | null;
  revenue: string | null;
  location: string | null;
  companyDescription: string | null;
  sourceData: Record<string, unknown>;
  contactCount: number;
  leadIds: string[];
}

function pickFirstNonEmpty(current: string | null, next: string | null): string | null {
  if (current && current.trim().length > 0) return current;
  if (next && next.trim().length > 0) return next.trim();
  return null;
}

/**
 * Deterministically collapses imported leads into unique companies while linking every contact lead ID.
 */
export function deduplicateCompaniesFromLeads(leads: CompanyLeadSource[]): DeduplicatedCompany[] {
  const byKey = new Map<string, DeduplicatedCompany>();

  for (const lead of leads) {
    const normalizedDomain = normalizeCompanyDomain(lead.companyDomain);
    const normalizedName = normalizeCompanyName(lead.companyName);
    const identityKey = buildCompanyIdentityKey({
      normalizedDomain,
      normalizedName,
      fallbackLeadId: lead.id,
    });
    const revenue = extractRevenueFromOriginalData(lead.originalData);

    const existing = byKey.get(identityKey);
    if (!existing) {
      byKey.set(identityKey, {
        identityKey,
        normalizedName,
        normalizedDomain,
        originalName: lead.companyName?.trim() || null,
        originalDomain: lead.companyDomain?.trim() || null,
        industry: lead.industry?.trim() || null,
        employeeCount: lead.employeeCount?.trim() || null,
        revenue,
        location: lead.location?.trim() || null,
        companyDescription: lead.companyDescription?.trim() || null,
        sourceData: {
          companyName: lead.companyName?.trim() || null,
          companyDomain: lead.companyDomain?.trim() || null,
          industry: lead.industry?.trim() || null,
          employeeCount: lead.employeeCount?.trim() || null,
          revenue,
          location: lead.location?.trim() || null,
          companyDescription: lead.companyDescription?.trim() || null,
        },
        contactCount: 1,
        leadIds: [lead.id],
      });
      continue;
    }

    existing.contactCount += 1;
    existing.leadIds.push(lead.id);
    existing.originalName = pickFirstNonEmpty(existing.originalName, lead.companyName);
    existing.originalDomain = pickFirstNonEmpty(existing.originalDomain, lead.companyDomain);
    existing.normalizedName = existing.normalizedName ?? normalizedName;
    existing.industry = pickFirstNonEmpty(existing.industry, lead.industry);
    existing.employeeCount = pickFirstNonEmpty(existing.employeeCount, lead.employeeCount);
    existing.revenue = pickFirstNonEmpty(existing.revenue, revenue);
    existing.location = pickFirstNonEmpty(existing.location, lead.location);
    existing.companyDescription = pickFirstNonEmpty(
      existing.companyDescription,
      lead.companyDescription
    );
    existing.sourceData = {
      companyName: existing.originalName,
      companyDomain: existing.originalDomain,
      industry: existing.industry,
      employeeCount: existing.employeeCount,
      revenue: existing.revenue,
      location: existing.location,
      companyDescription: existing.companyDescription,
    };
  }

  return Array.from(byKey.values());
}
