import { describe, expect, it } from "vitest";
import {
  FINAL_QUALIFIED_CSV_HEADERS,
  buildCsvExportFilename,
  createPaginatedCsvStream,
  formatCsvCell,
  formatQualifiedLeadCsvRow,
  sanitizeSpreadsheetCell,
} from "@/services/export/csv-export";

describe("CSV export serialization, formula-injection protection, and paginated streaming", () => {
  it("neutralizes spreadsheet formula injection payloads while preserving ordinary values", () => {
    // Direct formula prefixes
    expect(sanitizeSpreadsheetCell("=1+1")).toBe("'=1+1");
    expect(sanitizeSpreadsheetCell("=cmd|'/C calc'!A0")).toBe("'=cmd|'/C calc'!A0");
    expect(sanitizeSpreadsheetCell("+SUM(1,2)")).toBe("'+SUM(1,2)");
    expect(sanitizeSpreadsheetCell("-2+3")).toBe("'-2+3");
    expect(sanitizeSpreadsheetCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");

    // Tab, carriage return, leading whitespace, and multi-control combinations
    expect(sanitizeSpreadsheetCell(" +SUM(A1:A2)")).toBe("' +SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell("\t=1+1")).toBe("'\t=1+1");
    expect(sanitizeSpreadsheetCell(" \t=1+1")).toBe("' \t=1+1");
    expect(sanitizeSpreadsheetCell("\r@SUM(A1:A2)")).toBe("'\r@SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell("\r\n\t\u0000 -1+2")).toBe("'\r\n\t\u0000 -1+2");
    expect(sanitizeSpreadsheetCell("\tPlain tab text")).toBe("'\tPlain tab text");
    expect(sanitizeSpreadsheetCell('  =HYPERLINK("http://evil")')).toBe(
      '\'  =HYPERLINK("http://evil")'
    );

    // Ordinary text, emails, Unicode names/companies, and numeric values
    expect(sanitizeSpreadsheetCell("VP of Engineering")).toBe("VP of Engineering");
    expect(sanitizeSpreadsheetCell("pat.rivera@acme-cloud.io")).toBe("pat.rivera@acme-cloud.io");
    expect(sanitizeSpreadsheetCell("Forceget Supply Chain Logistics - Powered by AI")).toBe(
      "Forceget Supply Chain Logistics - Powered by AI"
    );
    expect(sanitizeSpreadsheetCell("José María")).toBe("José María");
    expect(sanitizeSpreadsheetCell("München Tech 株式会社")).toBe("München Tech 株式会社");
    expect(sanitizeSpreadsheetCell(91)).toBe("91");
    expect(sanitizeSpreadsheetCell(0)).toBe("0");
    // Export schema only uses 0-100 scores, while negative values are conservatively neutralized as text
    expect(sanitizeSpreadsheetCell(-42)).toBe("'-42");
  });

  it("properly escapes commas, quotes, line breaks, and Unicode in RFC 4180 CSV format", () => {
    expect(formatCsvCell('Alice, "CTO"')).toBe('"Alice, ""CTO"""');
    expect(formatCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
    expect(formatCsvCell("München Tech 株式会社")).toBe("München Tech 株式会社");

    const row = formatQualifiedLeadCsvRow({
      leadId: "lead_1",
      cleanedPersonName: "José",
      originalPersonName: 'Dr. José "Pepe" María',
      evaluatedJobTitle: "Chief Technology Officer, Platform",
      cleanedCompanyName: "Northwind",
      originalCompanyName: "=SUM(1,2) Northwind, LLC",
      email: "jose@northwind.io",
      companyDomain: "northwind.io",
      companyFitStatus: "STRONG_FIT",
      companyFitScore: 91,
      titleFitClassification: "FIT",
      matchedDecisionMakerCategory: "Engineering Leadership",
      personalEmailResult: "CORPORATE_EMAIL",
      domainMatchResult: "EXACT_MATCH",
      companyPromptVersionNumber: 2,
      titlePromptVersionNumber: 3,
      qualifiedAt: new Date("2026-12-03T12:00:00.000Z"),
    });

    expect(row).toContain("José");
    expect(row).toContain('"Dr. José ""Pepe"" María"');
    expect(row).toContain('"Chief Technology Officer, Platform"');
    expect(row).toContain('"\'=SUM(1,2) Northwind, LLC"');
    expect(row).toContain("v2,v3,2026-12-03T12:00:00.000Z");
  });

  it("streams large datasets incrementally across cursor batches without full-dataset buffering", async () => {
    const TOTAL_ROWS = 1500;
    const BATCH_SIZE = 200;
    let batchFetchCalls = 0;

    const stream = createPaginatedCsvStream({
      async fetchNextBatch(afterSequenceNumber) {
        batchFetchCalls += 1;
        if (afterSequenceNumber >= TOTAL_ROWS) {
          return [];
        }
        const count = Math.min(BATCH_SIZE, TOTAL_ROWS - afterSequenceNumber);
        return Array.from({ length: count }, (_, idx) => {
          const seq = afterSequenceNumber + idx + 1;
          return {
            sequenceNumber: seq,
            row: {
              leadId: `lead_${seq}`,
              cleanedPersonName: `Lead ${seq}`,
              originalPersonName: `Mr. Lead ${seq}`,
              evaluatedJobTitle: "CTO",
              cleanedCompanyName: `Company ${seq}`,
              originalCompanyName: `Company ${seq} Inc`,
              email: `lead${seq}@company${seq}.io`,
              companyDomain: `company${seq}.io`,
              companyFitStatus: "STRONG_FIT",
              companyFitScore: 85,
              titleFitClassification: "FIT",
              matchedDecisionMakerCategory: "Executive",
              personalEmailResult: "CORPORATE_EMAIL",
              domainMatchResult: "EXACT_MATCH",
              companyPromptVersionNumber: 1,
              titlePromptVersionNumber: 1,
              qualifiedAt: "2026-12-03T12:00:00.000Z",
            },
          };
        });
      },
      serializeRow: formatQualifiedLeadCsvRow,
    });

    const text = await new Response(stream).text();
    const lines = text.trim().split("\r\n");

    expect(lines[0]).toBe(FINAL_QUALIFIED_CSV_HEADERS.join(","));
    expect(lines).toHaveLength(TOTAL_ROWS + 1);
    expect(batchFetchCalls).toBe(Math.ceil(TOTAL_ROWS / BATCH_SIZE) + 1);

    const filename = buildCsvExportFilename({
      campaignName: "Q4 FinTech / Outbound!",
      jobId: "fjob_1234567890",
      exportedAt: new Date("2026-12-03T00:00:00Z"),
    });
    expect(filename).toBe("roister-q4-fintech-outbound-qualified-2026-12-03-34567890.csv");
  });
});
