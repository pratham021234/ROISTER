import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import type { FileStorageProvider, PutObjectInput, StoredObjectRef } from "./types";
import { StorageConfigurationError } from "./types";

export class LocalFileStorageProvider implements FileStorageProvider {
  public readonly providerType = "LOCAL" as const;
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), rootDir);
  }

  public isConfigured(): boolean {
    return !process.env.VERCEL;
  }

  private resolveSafePath(storageKey: string): string {
    const normalized = storageKey.replace(/^\/+/, "");
    const targetPath = path.resolve(this.rootDir, normalized);
    const relative = path.relative(this.rootDir, targetPath);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("Invalid storage key path.");
    }
    return targetPath;
  }

  public async putObject(input: PutObjectInput): Promise<StoredObjectRef> {
    if (!this.isConfigured()) {
      throw new StorageConfigurationError(
        "Local filesystem storage is disabled in Vercel deployments."
      );
    }

    const filePath = this.resolveSafePath(input.key);
    await fsp.mkdir(path.dirname(filePath), { recursive: true });
    await fsp.writeFile(filePath, input.buffer);

    const checksumSha256 = crypto.createHash("sha256").update(input.buffer).digest("hex");

    return {
      provider: this.providerType,
      storageKey: input.key,
      size: input.buffer.byteLength,
      mimeType: input.contentType,
      checksumSha256,
    };
  }

  public async getObjectBuffer(storageKey: string): Promise<Buffer> {
    const filePath = this.resolveSafePath(storageKey);
    return fsp.readFile(filePath);
  }

  public async getObjectStream(storageKey: string): Promise<Readable> {
    const filePath = this.resolveSafePath(storageKey);
    await fsp.access(filePath, fs.constants.R_OK);
    return fs.createReadStream(filePath);
  }

  public async deleteObject(storageKey: string): Promise<void> {
    const filePath = this.resolveSafePath(storageKey);
    await fsp.rm(filePath, { force: true });
  }
}
