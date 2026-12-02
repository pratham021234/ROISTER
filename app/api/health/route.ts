import { NextResponse } from "next/server";
import { checkDatabaseConnection } from "@/lib/db";
import { getEnvironmentReadiness } from "@/lib/env";

export async function GET() {
  const [readiness, dbStatus] = await Promise.all([
    Promise.resolve(getEnvironmentReadiness()),
    checkDatabaseConnection(),
  ]);

  const ready = readiness.requiredConfigured && dbStatus.connected;

  return NextResponse.json({
    status: ready ? "ok" : "setup_pending",
    service: "roister",
    readiness: {
      databaseConfigured: readiness.databaseConfigured,
      databaseConnected: dbStatus.connected,
      geminiConfigured: readiness.geminiConfigured,
      requiredConfigured: readiness.requiredConfigured,
    },
  });
}
