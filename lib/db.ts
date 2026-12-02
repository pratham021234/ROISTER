import { PrismaClient } from "@/lib/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
};

function getPgPool(): Pool {
  if (globalForPrisma.pgPool) {
    return globalForPrisma.pgPool;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Set DATABASE_URL in your environment before executing database queries."
    );
  }

  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 2000,
  });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.pgPool = pool;
  }

  return pool;
}

/**
 * Returns the shared server-side PrismaClient instance backed by PostgreSQL/Neon.
 * Throws an explicit configuration error if DATABASE_URL is not set when a query is attempted.
 */
export function getDb(): PrismaClient {
  if (typeof window !== "undefined") {
    throw new Error("Database client cannot be accessed in browser code.");
  }

  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma;
  }

  const pool = getPgPool();
  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({ adapter });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = client;
  }

  return client;
}

export interface DatabaseConnectionStatus {
  configured: boolean;
  connected: boolean;
}

/**
 * Checks whether DATABASE_URL is present and reachable via a lightweight SELECT 1 probe.
 */
export async function checkDatabaseConnection(): Promise<DatabaseConnectionStatus> {
  if (typeof window !== "undefined") {
    throw new Error("checkDatabaseConnection() must only be called on the server.");
  }

  if (!process.env.DATABASE_URL) {
    return { configured: false, connected: false };
  }

  try {
    const pool = getPgPool();
    await pool.query("SELECT 1");
    return { configured: true, connected: true };
  } catch {
    return { configured: true, connected: false };
  }
}
