import { getServerEnv, resolveStorageConfiguration } from "@/lib/env";
import type { StorageProviderType } from "@/types";
import { LocalFileStorageProvider } from "./local-storage";
import { VercelBlobStorageProvider } from "./vercel-blob-storage";
import { StorageConfigurationError, type FileStorageProvider } from "./types";

export * from "./types";
export { LocalFileStorageProvider } from "./local-storage";
export { VercelBlobStorageProvider } from "./vercel-blob-storage";

/**
 * Returns the active file storage provider configured for the runtime environment.
 * Throws StorageConfigurationError when required storage credentials are missing.
 */
export function getStorageProvider(): FileStorageProvider {
  const env = getServerEnv();
  const resolved = resolveStorageConfiguration(env);

  if (!resolved.configured) {
    throw new StorageConfigurationError(
      resolved.reason ?? "File storage provider is not configured."
    );
  }

  if (resolved.provider === "vercel-blob") {
    return new VercelBlobStorageProvider(env.BLOB_READ_WRITE_TOKEN);
  }

  return new LocalFileStorageProvider(env.LOCAL_STORAGE_DIR);
}

/**
 * Resolves a storage provider matching a previously persisted CampaignFile.storageProvider.
 */
export function getStorageProviderByType(provider: StorageProviderType): FileStorageProvider {
  const env = getServerEnv();
  if (provider === "VERCEL_BLOB") {
    const blobProvider = new VercelBlobStorageProvider(env.BLOB_READ_WRITE_TOKEN);
    if (!blobProvider.isConfigured()) {
      throw new StorageConfigurationError(
        "BLOB_READ_WRITE_TOKEN is required to read files stored in Vercel Blob."
      );
    }
    return blobProvider;
  }

  const localProvider = new LocalFileStorageProvider(env.LOCAL_STORAGE_DIR);
  if (!localProvider.isConfigured()) {
    throw new StorageConfigurationError(
      "Local filesystem storage is unavailable in Vercel deployments."
    );
  }
  return localProvider;
}
