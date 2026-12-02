import crypto from "node:crypto";
import { Readable } from "node:stream";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import { del, put } from "@vercel/blob";
import type { FileStorageProvider, PutObjectInput, StoredObjectRef } from "./types";
import { StorageConfigurationError } from "./types";

export class VercelBlobStorageProvider implements FileStorageProvider {
  public readonly providerType = "VERCEL_BLOB" as const;
  private readonly token: string | undefined;

  constructor(token?: string) {
    this.token = token;
  }

  public isConfigured(): boolean {
    return Boolean(this.token);
  }

  private requireToken(): string {
    if (!this.token) {
      throw new StorageConfigurationError(
        "BLOB_READ_WRITE_TOKEN is not configured for Vercel Blob storage."
      );
    }
    return this.token;
  }

  public async putObject(input: PutObjectInput): Promise<StoredObjectRef> {
    const token = this.requireToken();
    const blob = await put(input.key, input.buffer, {
      access: "private",
      contentType: input.contentType,
      addRandomSuffix: true,
      token,
    });

    const checksumSha256 = crypto.createHash("sha256").update(input.buffer).digest("hex");

    return {
      provider: this.providerType,
      storageKey: blob.url,
      size: input.buffer.byteLength,
      mimeType: input.contentType,
      checksumSha256,
    };
  }

  private async fetchBlobResponse(storageKey: string): Promise<Response> {
    const token = this.requireToken();
    const response = await fetch(storageKey, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`Failed to retrieve stored file from Vercel Blob (${response.status}).`);
    }

    return response;
  }

  public async getObjectBuffer(storageKey: string): Promise<Buffer> {
    const response = await this.fetchBlobResponse(storageKey);
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  public async getObjectStream(storageKey: string): Promise<Readable> {
    const response = await this.fetchBlobResponse(storageKey);
    if (!response.body) {
      throw new Error("Vercel Blob response body is empty.");
    }
    return Readable.fromWeb(response.body as unknown as NodeWebReadableStream<Uint8Array>);
  }

  public async deleteObject(storageKey: string): Promise<void> {
    const token = this.requireToken();
    await del(storageKey, { token });
  }
}
