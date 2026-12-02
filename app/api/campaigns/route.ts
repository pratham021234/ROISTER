import type { NextRequest } from "next/server";
import { requireWorkspaceContext } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { createCampaignSchema } from "@/features/campaigns/schemas/campaign-schemas";
import {
  createCampaignRecord,
  listCampaignRecords,
} from "@/features/campaigns/server/campaign-service";

export async function GET() {
  try {
    const { workspaceScope } = await requireWorkspaceContext();
    const campaigns = await listCampaignRecords(workspaceScope);
    return apiSuccess({ campaigns });
  } catch (err) {
    return handleApiError(err, "GET /api/campaigns");
  }
}

export async function POST(request: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const parsed = createCampaignSchema.parse(body);
    const { workspaceScope } = await requireWorkspaceContext();
    const campaign = await createCampaignRecord(workspaceScope, parsed);

    return apiSuccess({ campaign }, 201);
  } catch (err) {
    return handleApiError(err, "POST /api/campaigns");
  }
}
