import { normalizeCompanyDomain } from "@/services/company/company-identity";
import {
  isValidEmailSyntax,
  normalizeEmailAddress,
} from "@/services/validation/lead-preprocessing";
import type {
  DomainMatchCheckResult,
  PersonalEmailCheckResult,
  PostFitOverallStatus,
} from "@/types";

/**
 * Assignment-defined list of public/personal mailbox providers.
 */
export const PERSONAL_EMAIL_PROVIDERS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "ymail.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "protonmail.com",
  "proton.me",
]);

/**
 * Common two-label public suffixes used to extract registrable domain boundaries cleanly
 * without an external WHOIS/network lookup.
 */
const TWO_LABEL_PUBLIC_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "ac.uk",
  "gov.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.jp",
  "ne.jp",
  "or.jp",
  "co.in",
  "net.in",
  "org.in",
  "com.br",
  "com.sg",
  "co.nz",
  "com.mx",
  "co.za",
  "co.kr",
  "com.cn",
  "co.id",
  "com.hk",
  "com.tr",
  "com.ar",
]);

export interface RegistrableDomainParts {
  host: string;
  registrableDomain: string;
  rootName: string;
  publicSuffix: string;
}

/**
 * Safely parses and extracts the lowercase domain portion of an email address.
 * Returns null if the email is empty or fails strict syntax validation.
 */
export function extractEmailDomain(rawEmail: string | null | undefined): string | null {
  const normalized = normalizeEmailAddress(rawEmail);
  if (!normalized || !isValidEmailSyntax(normalized)) {
    return null;
  }
  const atIdx = normalized.lastIndexOf("@");
  if (atIdx < 1) return null;
  const domain = normalized.slice(atIdx + 1).trim();
  return domain.length > 0 ? domain : null;
}

/**
 * Splits a normalized domain hostname into registrable domain, root label, and suffix.
 */
export function extractRegistrableParts(domain: string): RegistrableDomainParts | null {
  const normalized = normalizeCompanyDomain(domain);
  if (!normalized) return null;

  const labels = normalized.split(".");
  if (labels.length < 2) return null;

  const lastTwo = `${labels[labels.length - 2]}.${labels[labels.length - 1]}`;
  if (labels.length >= 3 && TWO_LABEL_PUBLIC_SUFFIXES.has(lastTwo)) {
    const rootName = labels[labels.length - 3]!;
    return {
      host: normalized,
      registrableDomain: `${rootName}.${lastTwo}`,
      rootName,
      publicSuffix: lastTwo,
    };
  }

  const rootName = labels[labels.length - 2]!;
  const publicSuffix = labels[labels.length - 1]!;
  return {
    host: normalized,
    registrableDomain: `${rootName}.${publicSuffix}`,
    rootName,
    publicSuffix,
  };
}

/**
 * Evaluates whether an email belongs to a listed public mailbox provider.
 * Applies the assignment exception only when the company's own normalized domain matches the provider domain.
 */
export function validatePersonalEmail(params: {
  email: string | null | undefined;
  companyDomain: string | null | undefined;
}): {
  emailDomain: string | null;
  result: PersonalEmailCheckResult;
  passed: boolean;
  rejectionReason: "PERSONAL_EMAIL" | "INVALID_EMAIL" | null;
} {
  const emailDomain = extractEmailDomain(params.email);
  if (!emailDomain) {
    return {
      emailDomain: null,
      result: "INVALID_EMAIL",
      passed: false,
      rejectionReason: "INVALID_EMAIL",
    };
  }

  const normalizedCompanyDomain = normalizeCompanyDomain(params.companyDomain);
  if (PERSONAL_EMAIL_PROVIDERS.has(emailDomain)) {
    if (normalizedCompanyDomain === emailDomain) {
      return {
        emailDomain,
        result: "PERSONAL_DOMAIN_EXCEPTION",
        passed: true,
        rejectionReason: null,
      };
    }

    return {
      emailDomain,
      result: "PERSONAL_EMAIL_REJECTED",
      passed: false,
      rejectionReason: "PERSONAL_EMAIL",
    };
  }

  return {
    emailDomain,
    result: "CORPORATE_EMAIL",
    passed: true,
    rejectionReason: null,
  };
}

/**
 * Compares lead email domain against company website/domain transparently.
 * Matching tiers:
 * 1. Exact domain equality -> EXACT_MATCH
 * 2. Shared registrable domain (subdomains) -> SUBDOMAIN_MATCH
 * 3. Conservative cross-TLD match: exact rootName equality with rootName.length >= 3
 *    and neither registrable domain belonging to PERSONAL_EMAIL_PROVIDERS -> CROSS_TLD_MATCH
 * 4. Unusable/missing company domain -> UNVERIFIABLE (explicitly not auto-qualified)
 * 5. Any other difference (including substring similarity like acme vs acmecorp) -> MISMATCH
 */
export function compareCompanyAndEmailDomains(params: {
  emailDomain: string | null;
  companyDomain: string | null | undefined;
}): {
  normalizedCompanyDomain: string | null;
  result: DomainMatchCheckResult;
  passed: boolean;
  explanation: string;
} {
  const normalizedCompanyDomain = normalizeCompanyDomain(params.companyDomain);
  if (!normalizedCompanyDomain) {
    return {
      normalizedCompanyDomain: null,
      result: "UNVERIFIABLE",
      passed: false,
      explanation:
        "Company domain is missing or could not be reliably normalized without external lookup.",
    };
  }

  if (!params.emailDomain) {
    return {
      normalizedCompanyDomain,
      result: "MISMATCH",
      passed: false,
      explanation: "Lead email domain could not be extracted for company domain verification.",
    };
  }

  const emailParts = extractRegistrableParts(params.emailDomain);
  const companyParts = extractRegistrableParts(normalizedCompanyDomain);

  if (!emailParts || !companyParts) {
    return {
      normalizedCompanyDomain,
      result: "UNVERIFIABLE",
      passed: false,
      explanation: "Unable to parse registrable domain labels for comparison.",
    };
  }

  if (emailParts.host === companyParts.host) {
    return {
      normalizedCompanyDomain,
      result: "EXACT_MATCH",
      passed: true,
      explanation: `Exact domain match (${emailParts.host}).`,
    };
  }

  if (emailParts.registrableDomain === companyParts.registrableDomain) {
    return {
      normalizedCompanyDomain,
      result: "SUBDOMAIN_MATCH",
      passed: true,
      explanation: `Shared registrable domain (${emailParts.registrableDomain}) between ${emailParts.host} and ${companyParts.host}.`,
    };
  }

  if (
    emailParts.rootName === companyParts.rootName &&
    emailParts.rootName.length >= 3 &&
    !PERSONAL_EMAIL_PROVIDERS.has(emailParts.registrableDomain) &&
    !PERSONAL_EMAIL_PROVIDERS.has(companyParts.registrableDomain)
  ) {
    return {
      normalizedCompanyDomain,
      result: "CROSS_TLD_MATCH",
      passed: true,
      explanation: `Conservative root-name match ('${emailParts.rootName}') across different TLDs (.${emailParts.publicSuffix} vs .${companyParts.publicSuffix}).`,
    };
  }

  return {
    normalizedCompanyDomain,
    result: "MISMATCH",
    passed: false,
    explanation: `Email domain '${emailParts.host}' does not match company domain '${companyParts.host}'.`,
  };
}

/**
 * Executes complete post-fit email & domain validation for a lead record while preserving original inputs.
 */
export function evaluateLeadEmailAndDomain(params: {
  email: string;
  companyDomain: string | null | undefined;
}): {
  originalEmail: string;
  emailDomain: string | null;
  originalCompanyDomain: string | null;
  normalizedCompanyDomain: string | null;
  personalEmailResult: PersonalEmailCheckResult;
  domainMatchResult: DomainMatchCheckResult;
  domainMatchExplanation: string;
  overallStatus: PostFitOverallStatus;
  rejectionReason: string | null;
} {
  const originalEmail = params.email.trim();
  const originalCompanyDomain = params.companyDomain?.trim() || null;

  const personal = validatePersonalEmail({
    email: originalEmail,
    companyDomain: originalCompanyDomain,
  });

  const domainCheck = compareCompanyAndEmailDomains({
    emailDomain: personal.emailDomain,
    companyDomain: originalCompanyDomain,
  });

  let overallStatus: PostFitOverallStatus;
  let rejectionReason: string | null = null;

  if (!personal.passed) {
    overallStatus = "REJECTED";
    rejectionReason = personal.rejectionReason;
  } else if (domainCheck.result === "MISMATCH") {
    overallStatus = "REJECTED";
    rejectionReason = "DOMAIN_MISMATCH";
  } else if (domainCheck.result === "UNVERIFIABLE") {
    overallStatus = "UNVERIFIABLE";
    rejectionReason = "UNVERIFIABLE_DOMAIN";
  } else {
    overallStatus = "PASSED";
  }

  return {
    originalEmail,
    emailDomain: personal.emailDomain,
    originalCompanyDomain,
    normalizedCompanyDomain: domainCheck.normalizedCompanyDomain,
    personalEmailResult: personal.result,
    domainMatchResult: domainCheck.result,
    domainMatchExplanation: domainCheck.explanation,
    overallStatus,
    rejectionReason,
  };
}
