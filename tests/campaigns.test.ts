import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createCampaignSchema } from "@/features/campaigns/schemas/campaign-schemas";
import { CampaignNotFoundError } from "@/features/campaigns/server/campaign-service";

const store = new Map<
  string,
  {
    id: string;
    workspaceId: string;
    name: string;
    description: string | null;
    status: "DRAFT";
    createdAt: string;
    updatedAt: string;
  }
>();

vi.mock("@/features/campaigns/server/campaign-service", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/campaigns/server/campaign-service")>();

  return {
    ...actual,
    createCampaignRecord: vi.fn(
      async (workspaceId: string, input: { name: string; description?: string }) => {
        const now = new Date().toISOString();
        const record = {
          id: `cmp_${store.size + 1}`,
          workspaceId,
          name: input.name,
          description: input.description ?? null,
          status: "DRAFT" as const,
          createdAt: now,
          updatedAt: now,
        };
        store.set(record.id, record);
        return {
          ...record,
          latestImport: null,
          icpStatus: null,
          totalLeadsCount: 0,
          validLeadsCount: 0,
        };
      }
    ),
    listCampaignRecords: vi.fn(async (workspaceId: string) => {
      return Array.from(store.values())
        .filter((c) => c.workspaceId === workspaceId)
        .map((c) => ({
          ...c,
          latestImport: null,
          icpStatus: null,
          totalLeadsCount: 0,
          validLeadsCount: 0,
        }));
    }),
    getCampaignDetailRecord: vi.fn(async (campaignId: string, workspaceId: string) => {
      const found = store.get(campaignId);
      if (!found || found.workspaceId !== workspaceId) {
        throw new CampaignNotFoundError();
      }
      return {
        ...found,
        activeCsvFile: null,
        activeIcpFile: null,
        latestImportJob: null,
      };
    }),
  };
});

import {
  GET as listCampaignsHandler,
  POST as createCampaignHandler,
} from "@/app/api/campaigns/route";
import { GET as getCampaignHandler } from "@/app/api/campaigns/[campaignId]/route";

describe("Campaign creation and persistence routes", () => {
  beforeEach(() => {
    store.clear();
  });

  it("validates campaign names via Zod schema", () => {
    expect(createCampaignSchema.safeParse({ name: "" }).success).toBe(false);
    expect(createCampaignSchema.safeParse({ name: "A" }).success).toBe(false);
    expect(createCampaignSchema.safeParse({ name: "x".repeat(121) }).success).toBe(false);
    expect(
      createCampaignSchema.safeParse({
        name: "  Q4 Enterprise Outbound  ",
        description: "  Target FinTech VPs  ",
      }).success
    ).toBe(true);
  });

  it("creates a campaign and persists it across subsequent listing and detail fetches", async () => {
    const createReq = new NextRequest("http://localhost:3000/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Enterprise SaaS Leaders",
        description: "Series B+ US software companies",
      }),
    });

    const createRes = await createCampaignHandler(createReq);
    expect(createRes.status).toBe(201);
    const createJson = await createRes.json();
    expect(createJson.ok).toBe(true);
    expect(createJson.data.campaign.name).toBe("Enterprise SaaS Leaders");

    const listRes = await listCampaignsHandler();
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.data.campaigns).toHaveLength(1);
    expect(listJson.data.campaigns[0].id).toBe(createJson.data.campaign.id);

    const detailReq = new NextRequest(
      `http://localhost:3000/api/campaigns/${createJson.data.campaign.id}`
    );
    const detailRes = await getCampaignHandler(detailReq, {
      params: Promise.resolve({ campaignId: createJson.data.campaign.id }),
    });
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.data.campaign.name).toBe("Enterprise SaaS Leaders");
  });

  it("rejects invalid campaign names with 400 validation errors", async () => {
    const req = new NextRequest("http://localhost:3000/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: " " }),
    });

    const res = await createCampaignHandler(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("VALIDATION_ERROR");
    expect(json.error.fieldErrors.name).toBeDefined();
  });

  it("returns 404 for unknown campaign IDs", async () => {
    const req = new NextRequest("http://localhost:3000/api/campaigns/unknown-id");
    const res = await getCampaignHandler(req, {
      params: Promise.resolve({ campaignId: "unknown-id" }),
    });

    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("NOT_FOUND");
  });
});
