import { NextResponse } from "next/server";
import { getEnvironmentReadiness } from "@/lib/env";

export async function GET() {
  const readiness = getEnvironmentReadiness();

  return NextResponse.json({
    status: "ok",
    service: "roister",
    readiness: {
      databaseConfigured: readiness.databaseConfigured,
      geminiConfigured: readiness.geminiConfigured,
    },
  });
}
