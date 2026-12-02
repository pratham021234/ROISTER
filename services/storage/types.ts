import type { Readable } from "node:stream";
import type { StorageProviderType } from "@/types";

export interface StoredObjectRef {
  provider: StorageProviderType;
  storageKey: string;
  size: number;
  mimeType: string;
  checksumSha256: string;
}

export interface PutObjectInput {
  key: string;
  buffer: Buffer;
  contentType: string;
}

export interface FileStorageProvider {
  readonly providerType: StorageProviderType;
  isConfigured(): boolean;
  putObject(input: PutObjectInput): Promise<StoredObjectRef>;
  getObjectBuffer(storageKey: string): Promise<Buffer>;
  getObjectStream(storageKey: string): Promise<Readable>;
  deleteObject(storageKey: string): Promise<void>;
}

export class StorageConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageConfigurationError";
  }
}
