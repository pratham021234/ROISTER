import { describe, expect, it } from "vitest";
import {
  PdfValidationError,
  extractIcpPdfText,
  validatePdfFileMetadata,
} from "@/services/pdf/pdf-extractor";

/**
 * Generates a syntactically valid minimal PDF-1.4 document with an optional page text stream.
 */
function buildMinimalPdfBuffer(textContent?: string): Buffer {
  const streamContent = textContent
    ? `BT /F1 12 Tf 72 720 Td (${textContent.replace(/[()\\]/g, "\\$&")}) Tj ET`
    : "";

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, "ascii")} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "ascii"));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    const offset = String(offsets[i]).padStart(10, "0");
    pdf += `${offset} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return Buffer.from(pdf, "ascii");
}

describe("ICP PDF validation and text extraction", () => {
  it("rejects wrong extensions, invalid signatures, and empty files", () => {
    const validPdf = buildMinimalPdfBuffer("Ideal Customer Profile");

    expect(() =>
      validatePdfFileMetadata({
        fileName: "icp.txt",
        mimeType: "application/pdf",
        buffer: validPdf,
      })
    ).toThrowError(PdfValidationError);

    expect(() =>
      validatePdfFileMetadata({
        fileName: "icp.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.alloc(0),
      })
    ).toThrowError(/empty/i);

    expect(() =>
      validatePdfFileMetadata({
        fileName: "fake.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("NOT_A_PDF_HEADER"),
      })
    ).toThrowError(/signature/i);
  });

  it("rejects corrupted PDF payloads gracefully", async () => {
    const corrupted = Buffer.from("%PDF-1.4\n%%%corrupted-xref-and-objects%%%", "ascii");

    validatePdfFileMetadata({
      fileName: "broken.pdf",
      mimeType: "application/pdf",
      buffer: corrupted,
    });

    await expect(extractIcpPdfText(corrupted)).rejects.toThrowError(PdfValidationError);
  });

  it("extracts readable text from valid digital PDFs", async () => {
    const pdfBuffer = buildMinimalPdfBuffer("Target Mid-Market FinTech in North America");

    validatePdfFileMetadata({
      fileName: "fintech-icp.pdf",
      mimeType: "application/pdf",
      buffer: pdfBuffer,
    });

    const result = await extractIcpPdfText(pdfBuffer);
    expect(result.status).toBe("EXTRACTED");
    expect(result.pageCount).toBe(1);
    expect(result.text).toContain("Target Mid-Market FinTech in North America");
    expect(result.characterCount).toBeGreaterThan(20);
  });

  it("reports NO_TEXT_OCR_REQUIRED when a valid PDF has no extractable text", async () => {
    const scannedLikePdf = buildMinimalPdfBuffer(undefined);

    validatePdfFileMetadata({
      fileName: "scanned-icp.pdf",
      mimeType: "application/pdf",
      buffer: scannedLikePdf,
    });

    const result = await extractIcpPdfText(scannedLikePdf);
    expect(result.status).toBe("NO_TEXT_OCR_REQUIRED");
    expect(result.text).toBeNull();
    expect(result.characterCount).toBe(0);
    expect(result.message.toLowerCase()).toContain("ocr is not currently supported");
  });
});
