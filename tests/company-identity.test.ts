import { describe, expect, it } from "vitest";
import {
  buildCompanyIdentityKey,
  deduplicateCompaniesFromLeads,
  normalizeCompanyDomain,
  normalizeCompanyName,
} from "@/services/company/company-identity";

describe("Company identification and normalization", () => {
  it("normalizes domains across casing, whitespace, protocols, www, and URL paths", () => {
    expect(normalizeCompanyDomain("  HTTPS://WWW.Acme.COM/about?ref=1  ")).toBe("acme.com");
    expect(normalizeCompanyDomain("sub.domain.io:8080/pricing")).toBe("sub.domain.io");
    expect(normalizeCompanyDomain("   ")).toBeNull();
    expect(normalizeCompanyDomain("not a domain")).toBeNull();
  });

  it("normalizes company names without aggressively stripping suffixes", () => {
    expect(normalizeCompanyName("  Acme   Payments,   Inc. ")).toBe("acme payments, inc.");
    expect(normalizeCompanyName("   ")).toBeNull();
  });

  it("merges multiple contacts belonging to the same normalized domain", () => {
    const companies = deduplicateCompaniesFromLeads([
      {
        id: "lead_1",
        companyName: "Acme Corp",
        companyDomain: "https://www.acme.com",
        companyDescription: null,
        industry: "FinTech",
        employeeCount: null,
        location: "New York",
        originalData: {},
      },
      {
        id: "lead_2",
        companyName: "ACME CORPORATION",
        companyDomain: "acme.com/team",
        companyDescription: "Enterprise payment orchestration platform.",
        industry: null,
        employeeCount: "250",
        location: null,
        originalData: { Revenue: "$25M" },
      },
    ]);

    expect(companies).toHaveLength(1);
    expect(companies[0]?.identityKey).toBe("domain:acme.com");
    expect(companies[0]?.contactCount).toBe(2);
    expect(companies[0]?.leadIds).toEqual(["lead_1", "lead_2"]);
    expect(companies[0]?.employeeCount).toBe("250");
    expect(companies[0]?.revenue).toBe("$25M");
    expect(companies[0]?.companyDescription).toBe("Enterprise payment orchestration platform.");
  });

  it("never merges companies with similar names when their domains differ", () => {
    const companies = deduplicateCompaniesFromLeads([
      {
        id: "lead_1",
        companyName: "Apex Cloud",
        companyDomain: "apexcloud.io",
        companyDescription: null,
        industry: "SaaS",
        employeeCount: "120",
        location: "US",
        originalData: {},
      },
      {
        id: "lead_2",
        companyName: "Apex Cloud",
        companyDomain: "apexcloud.ai",
        companyDescription: null,
        industry: "AI",
        employeeCount: "40",
        location: "UK",
        originalData: {},
      },
    ]);

    expect(companies).toHaveLength(2);
    expect(companies.map((c) => c.identityKey)).toEqual([
      "domain:apexcloud.io",
      "domain:apexcloud.ai",
    ]);
  });

  it("handles missing domains by falling back to exact normalized name and isolating similar names", () => {
    const companies = deduplicateCompaniesFromLeads([
      {
        id: "lead_1",
        companyName: "  Northstar  Bio ",
        companyDomain: null,
        companyDescription: null,
        industry: "Biotech",
        employeeCount: null,
        location: null,
        originalData: {},
      },
      {
        id: "lead_2",
        companyName: "northstar bio",
        companyDomain: "",
        companyDescription: "Genomics tooling",
        industry: null,
        employeeCount: "80",
        location: null,
        originalData: {},
      },
      {
        id: "lead_3",
        companyName: "Northstar Biotech",
        companyDomain: null,
        companyDescription: null,
        industry: null,
        employeeCount: null,
        location: null,
        originalData: {},
      },
      {
        id: "lead_4",
        companyName: null,
        companyDomain: null,
        companyDescription: null,
        industry: null,
        employeeCount: null,
        location: null,
        originalData: {},
      },
    ]);

    expect(companies).toHaveLength(3);
    expect(companies[0]?.contactCount).toBe(2);
    expect(companies[1]?.identityKey).toBe("name:northstar biotech");
    expect(companies[2]?.identityKey).toBe("lead:lead_4");
    expect(
      buildCompanyIdentityKey({
        normalizedDomain: null,
        normalizedName: null,
        fallbackLeadId: "lead_x",
      })
    ).toBe("lead:lead_x");
  });
});
