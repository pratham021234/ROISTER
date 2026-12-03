import type { NextRequest } from "next/server";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import {
  runWorkerTick,
  verifyWorkerAuthorizationHeader,
} from "@/features/worker/server/cron-worker-service";

async function handleWorkerTick(request: NextRequest) {
  const auth = verifyWorkerAuthorizationHeader(request.headers.get("authorization"));
  if (!auth.ok) {
    return apiError(auth.code, auth.message, auth.status);
  }

  try {
    const result = await runWorkerTick();
    return apiSuccess(result);
  } catch (err) {
    return handleApiError(err, "INTERNAL /api/internal/worker/tick");
  }
}

export async function GET(request: NextRequest) {
  return handleWorkerTick(request);
}

export async function POST(request: NextRequest) {
  return handleWorkerTick(request);
}
