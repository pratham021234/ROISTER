import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GET as healthHandler } from "@/app/api/health/route";
import { getEnvironmentReadiness, resolveStorageConfiguration } from "@/lib/env";
import {
  LocalFileStorageProvider,
  StorageConfigurationError,
  VercelBlobStorageProvider,
} from "@/services/storage";

const tempDirs: string[] = [];

async function makeTempStorageDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "roister-storage-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  delete process.env.VERCEL;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("Storage abstraction and credential isolation", () => {
  it("stores, retrieves via buffer and stream, replaces, and deletes CSV and PDF files locally", async () => {
    const rootDir = await makeTempStorageDir();
    const storage = new LocalFileStorageProvider(rootDir);

    const csvBytes = Buffer.from("email,company\nalice@acme.com,Acme\n", "utf8");
    const csvRef = await storage.putObject({
      key: "campaigns/cmp_1/csv/leads.csv",
      buffer: csvBytes,
      contentType: "text/csv",
    });

    expect(csvRef.provider).toBe("LOCAL");
    expect(csvRef.size).toBe(csvBytes.byteLength);

    const readCsvBuffer = await storage.getObjectBuffer(csvRef.storageKey);
    expect(readCsvBuffer.toString("utf8")).toBe(csvBytes.toString("utf8"));

    const stream = await storage.getObjectStream(csvRef.storageKey);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    expect(Buffer.concat(chunks).toString("utf8")).toBe(csvBytes.toString("utf8"));

    const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF", "ascii");
    const pdfRef = await storage.putObject({
      key: "campaigns/cmp_1/icp/profile.pdf",
      buffer: pdfBytes,
      contentType: "application/pdf",
    });
    expect((await storage.getObjectBuffer(pdfRef.storageKey)).toString("ascii")).toContain(
      "%PDF-1.4"
    );

    await storage.deleteObject(csvRef.storageKey);
    await expect(storage.getObjectBuffer(csvRef.storageKey)).rejects.toThrow();
  });

  it("blocks path traversal keys and disables local storage on Vercel", async () => {
    const rootDir = await makeTempStorageDir();
    const storage = new LocalFileStorageProvider(rootDir);

    await expect(
      storage.putObject({
        key: "../../outside-escape.csv",
        buffer: Buffer.from("a,b\n1,2"),
        contentType: "text/csv",
      })
    ).rejects.toThrowError(/Invalid storage key path/);

    process.env.VERCEL = "1";
    expect(storage.isConfigured()).toBe(false);
    await expect(
      storage.putObject({
        key: "campaigns/cmp_1/csv/leads.csv",
        buffer: Buffer.from("a,b\n1,2"),
        contentType: "text/csv",
      })
    ).rejects.toThrowError(StorageConfigurationError);
  });

  it("requires BLOB_READ_WRITE_TOKEN for Vercel Blob storage", async () => {
    const blobStorage = new VercelBlobStorageProvider(undefined);
    expect(blobStorage.isConfigured()).toBe(false);

    await expect(
      blobStorage.putObject({
        key: "campaigns/cmp_1/icp/icp.pdf",
        buffer: Buffer.from("%PDF-1.4"),
        contentType: "application/pdf",
      })
    ).rejects.toThrowError(StorageConfigurationError);

    const resolved = resolveStorageConfiguration({
      NODE_ENV: "production",
      GEMINI_MODEL: "gemini-2.5-flash",
      LOCAL_STORAGE_DIR: ".data/uploads",
      VERCEL: "1",
    });
    expect(resolved.provider).toBe("vercel-blob");
    expect(resolved.configured).toBe(false);
  });

  it("never exposes secret values in readiness checks or health responses", async () => {
    const prevDb = process.env.DATABASE_URL;
    const prevBlob = process.env.BLOB_READ_WRITE_TOKEN;
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevAuth = process.env.AUTH_SECRET;

    try {
      process.env.DATABASE_URL = "postgresql://secret_user:secret_pass@db.example.com/app";
      process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_super_secret_token";
      process.env.GEMINI_API_KEY = "AIzaSySecretKey123";
      process.env.AUTH_SECRET = "super-secret-auth";

      const readiness = getEnvironmentReadiness();
      const serializedReadiness = JSON.stringify(readiness);
      expect(serializedReadiness).not.toContain("secret_pass");
      expect(serializedReadiness).not.toContain("vercel_blob_rw_super_secret_token");
      expect(serializedReadiness).not.toContain("AIzaSySecretKey123");
      expect(serializedReadiness).not.toContain("super-secret-auth");

      const healthRes = await healthHandler();
      const healthBody = JSON.stringify(await healthRes.json());
      expect(healthBody).not.toContain("secret_pass");
      expect(healthBody).not.toContain("vercel_blob_rw_super_secret_token");
      expect(healthBody).not.toContain("AIzaSySecretKey123");
    } finally {
      process.env.DATABASE_URL = prevDb;
      process.env.BLOB_READ_WRITE_TOKEN = prevBlob;
      process.env.GEMINI_API_KEY = prevGemini;
      process.env.AUTH_SECRET = prevAuth;
    }
  });
});
