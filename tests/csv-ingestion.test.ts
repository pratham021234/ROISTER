import { describe, expect, it } from "vitest";
import {
  CsvValidationError,
  streamCsvInBatches,
  validateCsvFileMetadata,
  type CsvBatchPayload,
} from "@/services/csv/csv-parser";
import { resolveHeaderMapping } from "@/services/csv/header-mapper";
import {
  normalizeEmailAddress,
  preprocessLeadBatch,
} from "@/services/validation/lead-preprocessing";

describe("CSV file validation, streaming parser, and preprocessing", () => {
  it("validates extensions, MIME types, empty files, and binary payloads", () => {
    expect(() =>
      validateCsvFileMetadata({
        fileName: "leads.xlsx",
        mimeType: "text/csv",
        buffer: Buffer.from("email\na@b.com"),
      })
    ).toThrowError(CsvValidationError);

    expect(() =>
      validateCsvFileMetadata({
        fileName: "empty.csv",
        mimeType: "text/csv",
        buffer: Buffer.alloc(0),
      })
    ).toThrowError(/empty/i);

    expect(() =>
      validateCsvFileMetadata({
        fileName: "binary.csv",
        mimeType: "text/csv",
        buffer: Buffer.from([0x25, 0x50, 0x00, 0x44, 0x46]),
      })
    ).toThrowError(/binary/i);
  });

  it("rejects CSVs with missing headers or no data rows", async () => {
    await expect(
      streamCsvInBatches(Buffer.from(" , , \n1,2,3\n"), {
        onBatch: async () => {},
      })
    ).rejects.toThrowError(/header/i);

    await expect(
      streamCsvInBatches(Buffer.from("Email,Company,Title\n"), {
        onBatch: async () => {},
      })
    ).rejects.toThrowError(/no lead rows/i);
  });

  it("handles UTF-8 BOM, quoted values, and commas inside quoted fields", async () => {
    const csvWithBom =
      "\uFEFFEmail,Full Name,Job Title,Company Name,Custom Territory\n" +
      'alice@acme.io,"Alice, M. Chen","VP, Revenue Operations","Acme, Inc.","North America, West"\n';

    const batches: CsvBatchPayload[] = [];
    const result = await streamCsvInBatches(Buffer.from(csvWithBom, "utf8"), {
      batchSize: 50,
      onBatch: async (batch) => {
        batches.push(batch);
      },
    });

    expect(result.headers[0]).toBe("Email");
    expect(result.totalDataRows).toBe(1);
    expect(result.totalRowErrors).toBe(0);
    expect(batches[0]?.rows[0]?.originalData).toEqual({
      Email: "alice@acme.io",
      "Full Name": "Alice, M. Chen",
      "Job Title": "VP, Revenue Operations",
      "Company Name": "Acme, Inc.",
      "Custom Territory": "North America, West",
    });

    const summary = preprocessLeadBatch(batches[0]!.rows, result.headerMapping, new Set<string>());
    expect(summary.validCount).toBe(1);
    expect(summary.records[0]?.normalizedData.companyName).toBe("Acme, Inc.");
    expect(summary.records[0]?.normalizedData.jobTitle).toBe("VP, Revenue Operations");
  });

  it("captures malformed individual rows without halting valid rows", async () => {
    const csvContent = [
      "email,company,title",
      "valid1@alpha.com,Alpha Corp,CTO",
      "broken-row-missing-columns",
      'valid2@beta.com,"Beta, LLC",VP Engineering',
    ].join("\n");

    const batches: CsvBatchPayload[] = [];
    const result = await streamCsvInBatches(Buffer.from(csvContent, "utf8"), {
      batchSize: 10,
      onBatch: async (batch) => {
        batches.push(batch);
      },
    });

    expect(result.totalDataRows).toBe(3);
    expect(result.totalRowErrors).toBe(1);
    expect(batches[0]?.rowErrors).toHaveLength(1);
    expect(batches[0]?.rowErrors[0]?.sourceRowNumber).toBe(3);
    expect(batches[0]?.rows).toHaveLength(2);
    expect(batches[0]?.rows[0]?.sourceRowNumber).toBe(2);
    expect(batches[0]?.rows[1]?.sourceRowNumber).toBe(4);
  });

  it("enforces blank, malformed, and case-insensitive duplicate email preprocessing", async () => {
    const csvContent = [
      "Work Email,First Name,Last Name,Company",
      "Alice@Acme.com,Alice,Smith,Acme",
      "   ,Bob,Blank,NoMail",
      "not-an-email,Carol,Bad,BadMail",
      "bad..dots@example.com,Dave,Dots,BadMail",
      "  alice@acme.com ,Alice,Duplicate,Acme",
      "erin@globex.io,Erin,Valid,Globex",
    ].join("\n");

    const batches: CsvBatchPayload[] = [];
    const result = await streamCsvInBatches(Buffer.from(csvContent, "utf8"), {
      batchSize: 100,
      onBatch: async (batch) => {
        batches.push(batch);
      },
    });

    const seen = new Set<string>();
    const summary = preprocessLeadBatch(batches[0]!.rows, result.headerMapping, seen);

    expect(summary.validCount).toBe(2);
    expect(summary.blankEmailCount).toBe(1);
    expect(summary.malformedEmailCount).toBe(2);
    expect(summary.duplicateEmailCount).toBe(1);
    expect(
      summary.validCount +
        summary.blankEmailCount +
        summary.malformedEmailCount +
        summary.duplicateEmailCount
    ).toBe(batches[0]!.rows.length);

    expect(summary.records[0]?.preprocessingStatus).toBe("VALID");
    expect(summary.records[0]?.emailNormalized).toBe("alice@acme.com");
    expect(summary.records[1]?.preprocessingStatus).toBe("REJECTED_BLANK_EMAIL");
    expect(summary.records[2]?.preprocessingStatus).toBe("REJECTED_MALFORMED_EMAIL");
    expect(summary.records[4]?.preprocessingStatus).toBe("REJECTED_DUPLICATE_EMAIL");
    expect(summary.records[5]?.preprocessingStatus).toBe("VALID");
  });

  it("streams thousands of rows in bounded batches with deterministic deduplication", async () => {
    const lines = ["email,company,title"];
    for (let i = 1; i <= 2500; i++) {
      const email = i % 500 === 0 ? "duplicate@example.com" : `lead${i}@company${i}.io`;
      lines.push(`${email},Company ${i},Director`);
    }
    const bigCsv = Buffer.from(lines.join("\n"), "utf8");

    const batchSizes: number[] = [];
    const seen = new Set<string>();
    let totalValid = 0;
    let totalDuplicates = 0;

    const result = await streamCsvInBatches(bigCsv, {
      batchSize: 250,
      onBatch: async (batch) => {
        batchSizes.push(batch.rows.length);
        const mapping = resolveHeaderMapping(["email", "company", "title"]);
        const preprocessed = preprocessLeadBatch(batch.rows, mapping, seen);
        totalValid += preprocessed.validCount;
        totalDuplicates += preprocessed.duplicateEmailCount;
      },
    });

    expect(result.totalDataRows).toBe(2500);
    expect(result.totalBatches).toBe(10);
    expect(batchSizes.every((size) => size === 250)).toBe(true);
    expect(totalValid).toBe(2496);
    expect(totalDuplicates).toBe(4);
    expect(normalizeEmailAddress("  TEST@Domain.COM ")).toBe("test@domain.com");
  });
});
