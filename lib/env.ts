import { z } from "zod";
import { APP_CONFIG } from "./config";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required").optional(),
  DIRECT_URL: z.string().min(1, "DIRECT_URL is required").optional(),
  STORAGE_PROVIDER: z.enum(["local", "vercel-blob"]).optional(),
  LOCAL_STORAGE_DIR: z.string().min(1).default(".data/uploads"),
  BLOB_READ_WRITE_TOKEN: z.string().min(1).optional(),
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required").optional(),
  GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
  AUTH_SECRET: z.string().optional(),
  WORKER_CRON_SECRET: z.string().min(1).optional(),
  CRON_SECRET: z.string().min(1).optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  VERCEL: z.string().optional(),
});

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z.string().default("roister."),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type PublicEnv = z.infer<typeof publicEnvSchema>;

/**
 * Validates and returns server-side environment variables.
 * Never import this module from Client Components.
 */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must only be called on the server.");
  }

  return serverEnvSchema.parse({
    DATABASE_URL: process.env.DATABASE_URL || undefined,
    DIRECT_URL: process.env.DIRECT_URL || undefined,
    STORAGE_PROVIDER: process.env.STORAGE_PROVIDER || undefined,
    LOCAL_STORAGE_DIR: process.env.LOCAL_STORAGE_DIR || undefined,
    BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN || undefined,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || undefined,
    GEMINI_MODEL: process.env.GEMINI_MODEL || undefined,
    AUTH_SECRET: process.env.AUTH_SECRET || undefined,
    WORKER_CRON_SECRET: process.env.WORKER_CRON_SECRET || undefined,
    CRON_SECRET: process.env.CRON_SECRET || undefined,
    NODE_ENV: process.env.NODE_ENV || undefined,
    VERCEL: process.env.VERCEL || undefined,
  });
}

/**
 * Validates and returns safe public environment configuration.
 */
export function getPublicEnv(): PublicEnv {
  return publicEnvSchema.parse({
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME || undefined,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || undefined,
  });
}

export type ResolvedStorageProvider = "local" | "vercel-blob";

export function resolveStorageConfiguration(env: ServerEnv): {
  provider: ResolvedStorageProvider;
  configured: boolean;
  reason?: string;
} {
  const isVercelDeployment = Boolean(env.VERCEL);
  const requested = env.STORAGE_PROVIDER;

  if (requested === "vercel-blob" || (isVercelDeployment && !requested)) {
    if (!env.BLOB_READ_WRITE_TOKEN) {
      return {
        provider: "vercel-blob",
        configured: false,
        reason: "BLOB_READ_WRITE_TOKEN is required for Vercel Blob storage.",
      };
    }
    return { provider: "vercel-blob", configured: true };
  }

  if (isVercelDeployment && requested === "local") {
    return {
      provider: "local",
      configured: false,
      reason:
        "Local filesystem storage is disabled on Vercel deployments. Configure STORAGE_PROVIDER=vercel-blob and BLOB_READ_WRITE_TOKEN.",
    };
  }

  return { provider: "local", configured: true };
}

export interface EnvironmentReadiness {
  databaseConfigured: boolean;
  directDatabaseConfigured: boolean;
  storageProvider: ResolvedStorageProvider;
  storageConfigured: boolean;
  storageReason?: string;
  geminiConfigured: boolean;
  geminiModel: string;
  authSecretConfigured: boolean;
  workerSecretConfigured: boolean;
  requiredConfigured: boolean;
  environment: ServerEnv["NODE_ENV"];
}

/**
 * Reports configuration readiness without exposing secret values.
 */
export function getEnvironmentReadiness(): EnvironmentReadiness {
  const env = getServerEnv();
  const databaseConfigured = Boolean(env.DATABASE_URL);
  const geminiConfigured = Boolean(env.GEMINI_API_KEY);
  const storage = resolveStorageConfiguration(env);

  return {
    databaseConfigured,
    directDatabaseConfigured: Boolean(env.DIRECT_URL),
    storageProvider: storage.provider,
    storageConfigured: storage.configured,
    storageReason: storage.reason,
    geminiConfigured,
    geminiModel: env.GEMINI_MODEL,
    authSecretConfigured: Boolean(env.AUTH_SECRET),
    workerSecretConfigured: Boolean(env.WORKER_CRON_SECRET || env.CRON_SECRET),
    requiredConfigured: databaseConfigured && storage.configured,
    environment: env.NODE_ENV,
  };
}

export interface ProcessingSettingItem {
  label: string;
  value: string;
}

/**
 * Combines server environment settings and shared runtime defaults for display.
 */
export function getWorkspaceRuntimeConfig(): {
  enforced: boolean;
  items: ProcessingSettingItem[];
} {
  const env = getServerEnv();
  const defaults = APP_CONFIG.processingDefaults;

  return {
    enforced: defaults.enforced,
    items: [
      { label: "AI Model", value: env.GEMINI_MODEL },
      { label: "CSV Batch Chunk", value: `${defaults.csvChunkSizeRows} rows` },
      { label: "AI Concurrency", value: `${defaults.aiBatchConcurrency} workers` },
      { label: "Max CSV Upload", value: `${defaults.maxCsvUploadMb} MB` },
      { label: "Max ICP PDF", value: `${defaults.maxIcpPdfMb} MB` },
    ],
  };
}
