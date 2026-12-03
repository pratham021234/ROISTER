import { describe, expect, it } from "vitest";
import { cleanCompanyName, cleanPersonName } from "@/services/cleaning/name-cleaning";
import {
  PERSONAL_EMAIL_PROVIDERS,
  compareCompanyAndEmailDomains,
  evaluateLeadEmailAndDomain,
  validatePersonalEmail,
} from "@/services/validation/email-domain-validation";

describe("Post-fit email validation and company domain matching", () => {
  it("rejects every listed public email provider case-insensitively and avoids false substring matches", () => {
    const listedProviders = [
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
    ];

    expect(Array.from(PERSONAL_EMAIL_PROVIDERS).sort()).toEqual([...listedProviders].sort());

    for (const provider of listedProviders) {
      const upperEmail = `Alex.Tester@${provider.toUpperCase()}`;
      const rejected = validatePersonalEmail({ email: upperEmail, companyDomain: "acme.com" });
      expect(rejected.passed).toBe(false);
      expect(rejected.result).toBe("PERSONAL_EMAIL_REJECTED");
      expect(rejected.rejectionReason).toBe("PERSONAL_EMAIL");

      // Exception case: company's own domain equals the provider domain
      const exception = validatePersonalEmail({ email: upperEmail, companyDomain: provider });
      expect(exception.passed).toBe(true);
      expect(exception.result).toBe("PERSONAL_DOMAIN_EXCEPTION");
      expect(exception.rejectionReason).toBeNull();
    }

    // Non-substring safety check
    const corporateLookalike = validatePersonalEmail({
      email: "alex@mygmail.com",
      companyDomain: "mygmail.com",
    });
    expect(corporateLookalike.passed).toBe(true);
    expect(corporateLookalike.result).toBe("CORPORATE_EMAIL");
  });

  it("evaluates exact domains, subdomains, different TLDs, mismatches, and UNVERIFIABLE domains", () => {
    // Assignment examples
    expect(
      evaluateLeadEmailAndDomain({ email: "pat@acme.io", companyDomain: "acme.com" })
    ).toMatchObject({
      overallStatus: "PASSED",
      domainMatchResult: "CROSS_TLD_MATCH",
      rejectionReason: null,
    });

    expect(
      evaluateLeadEmailAndDomain({
        email: "john@acme.com",
        companyDomain: "https://www.acme.com/about",
      })
    ).toMatchObject({
      overallStatus: "PASSED",
      normalizedCompanyDomain: "acme.com",
      domainMatchResult: "EXACT_MATCH",
      rejectionReason: null,
    });

    expect(
      evaluateLeadEmailAndDomain({ email: "lee@otherco.com", companyDomain: "acme.com" })
    ).toMatchObject({
      overallStatus: "REJECTED",
      domainMatchResult: "MISMATCH",
      rejectionReason: "DOMAIN_MISMATCH",
    });

    expect(
      evaluateLeadEmailAndDomain({ email: "jane@gmail.com", companyDomain: "acme.com" })
    ).toMatchObject({
      overallStatus: "REJECTED",
      personalEmailResult: "PERSONAL_EMAIL_REJECTED",
      rejectionReason: "PERSONAL_EMAIL",
    });

    expect(
      evaluateLeadEmailAndDomain({ email: "jane@gmail.com", companyDomain: "gmail.com" })
    ).toMatchObject({
      overallStatus: "PASSED",
      personalEmailResult: "PERSONAL_DOMAIN_EXCEPTION",
      domainMatchResult: "EXACT_MATCH",
      rejectionReason: null,
    });

    // Subdomains including multi-label ccTLD
    expect(
      compareCompanyAndEmailDomains({
        emailDomain: "eu.sales.acme.co.uk",
        companyDomain: "https://www.acme.co.uk/team",
      })
    ).toMatchObject({
      result: "SUBDOMAIN_MATCH",
      passed: true,
    });

    // Safeguard against substring false matches and overly short roots
    expect(
      compareCompanyAndEmailDomains({
        emailDomain: "user@acmecorp.com".split("@")[1]!,
        companyDomain: "acme.com",
      })
    ).toMatchObject({
      result: "MISMATCH",
      passed: false,
    });
    expect(
      compareCompanyAndEmailDomains({
        emailDomain: "ai.io",
        companyDomain: "ai.com",
      })
    ).toMatchObject({
      result: "MISMATCH",
      passed: false,
    });

    // Missing/unusable company domain -> UNVERIFIABLE (never silently PASSED)
    expect(
      evaluateLeadEmailAndDomain({ email: "founder@stealthco.com", companyDomain: null })
    ).toMatchObject({
      overallStatus: "UNVERIFIABLE",
      domainMatchResult: "UNVERIFIABLE",
      rejectionReason: "UNVERIFIABLE_DOMAIN",
    });
  });
});

describe("Post-fit person and company name cleaning", () => {
  it("implements person name prefixes, emoji/symbol removal, and first-word retention rules", () => {
    // Supplied examples
    expect(cleanPersonName({ fullName: "Dr. Mary Ann" })).toMatchObject({
      originalName: "Dr. Mary Ann",
      cleanedName: "Mary",
      prefixRemoved: true,
    });
    expect(cleanPersonName({ fullName: "Prof. John" })).toMatchObject({
      originalName: "Prof. John",
      cleanedName: "John",
      prefixRemoved: true,
    });
    expect(cleanPersonName({ fullName: "Jane Smith" })).toMatchObject({
      originalName: "Jane Smith",
      cleanedName: "Jane Smith",
      prefixRemoved: false,
      symbolRemoved: false,
    });

    // All remaining honorific prefixes
    for (const prefix of ["Dr", "Prof", "Professor", "Mr.", "Mrs", "Ms.", "Miss", "Sir"]) {
      const cleaned = cleanPersonName({ fullName: `${prefix} Elena Rostova` });
      expect(cleaned.cleanedName).toBe("Elena");
      expect(cleaned.prefixRemoved).toBe(true);
    }

    // Emoji & symbol removal triggers first-word retention when multi-word remains
    expect(cleanPersonName({ fullName: "🚀 Alice Wonderland" })).toMatchObject({
      cleanedName: "Alice",
      symbolRemoved: true,
    });

    // Preserves valid hyphens, apostrophes, and Unicode letters
    expect(cleanPersonName({ fullName: "Mary-Jane O'Connor" })).toMatchObject({
      cleanedName: "Mary-Jane O'Connor",
    });
    expect(cleanPersonName({ fullName: "Mrs. Jean-Luc O'Neill" })).toMatchObject({
      cleanedName: "Jean-Luc",
    });
    expect(cleanPersonName({ fullName: "José María" })).toMatchObject({
      cleanedName: "José María",
    });

    // Safe handling of blank and symbol-only inputs
    expect(cleanPersonName({ fullName: "   " }).cleanedName).toBeNull();
    expect(cleanPersonName({ fullName: "★🚀!!!" }).cleanedName).toBeNull();
  });

  it("implements company name legal-suffix, headline, and parenthetical alias cleaning rules", () => {
    // All supplied assignment examples
    expect(cleanCompanyName("Forceget Supply Chain Logistics - Powered by AI").cleanedName).toBe(
      "Forceget Supply Chain Logistics"
    );
    expect(cleanCompanyName("TFWW, Inc (TForce Worldwide)").cleanedName).toBe("TForce Worldwide");
    expect(cleanCompanyName("Acme Inc").cleanedName).toBe("Acme");
    expect(cleanCompanyName("Northwind LLC").cleanedName).toBe("Northwind");
    expect(cleanCompanyName("Example Ltd.").cleanedName).toBe("Example");

    // Additional legal suffix punctuation & multi-suffix patterns
    expect(cleanCompanyName("Meridian Tech, Pte. Ltd.").cleanedName).toBe("Meridian Tech");
    expect(cleanCompanyName("Harbor Capital, Co., Ltd.").cleanedName).toBe("Harbor Capital");
    expect(cleanCompanyName("Beacon Partners L.L.P.").cleanedName).toBe("Beacon Partners");
    expect(cleanCompanyName("Vanguard Systems Incorporated").cleanedName).toBe("Vanguard Systems");
    expect(cleanCompanyName("Solaris Dynamics Limited").cleanedName).toBe("Solaris Dynamics");

    // Parenthetical noise removal without blindly discarding real company name
    expect(cleanCompanyName("Acme Cloud Inc. (USA)").cleanedName).toBe("Acme Cloud");

    // Preserves meaningful words at start/middle and preserves original name separately
    const preserved = cleanCompanyName("Limited Editions Studio LLC");
    expect(preserved.originalName).toBe("Limited Editions Studio LLC");
    expect(preserved.cleanedName).toBe("Limited Editions Studio");

    expect(cleanCompanyName("   ").cleanedName).toBeNull();
  });
});
