import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockState = {
  workerSecret: "test-cron-secret-12345",
  cronSecret: "",
  companyJobs: [{ id: "cjob_1", campaignId: "cmp_1", workspaceId: "ws_1" }],
  titleJobs: [{ id: "tjob_1", campaignId: "cmp_1", workspaceId: "ws_1" }],
  postFitJobs: [] as Array<{ id: string; campaignId: string; workspaceId: string }>,
  finalJobs: [] as Array<{ id: string; campaignId: string; workspaceId: string }>,
  processedCompanyIds: [] as string[],
  processedTitleIds: [] as string[],
  throwConflictOnTitle: false,
};

vi.mock("@/lib/env", () => ({
  getServerEnv: () => ({
    WORKER_CRON_SECRET: mockState.workerSecret || undefined,
    CRON_SECRET: mockState.cronSecret || undefined,
    GEMINI_MODEL: "gemini-2.5-flash",
    LOCAL_STORAGE_DIR: ".data/uploads",
    NODE_ENV: "test",
  }),
}));

vi.mock("@/lib/db", () => ({
  getDb: () => ({
    companyQualificationJob: {
      findMany: async () =>
        mockState.companyJobs.map((j) => ({
          id: j.id,
          campaignId: j.campaignId,
          campaign: { workspaceId: j.workspaceId },
        })),
    },
    titleQualificationJob: {
      findMany: async () =>
        mockState.titleJobs.map((j) => ({
          id: j.id,
          campaignId: j.campaignId,
          campaign: { workspaceId: j.workspaceId },
        })),
    },
    postFitValidationJob: {
      findMany: async () =>
        mockState.postFitJobs.map((j) => ({
          id: j.id,
          campaignId: j.campaignId,
          campaign: { workspaceId: j.workspaceId },
        })),
    },
    finalQualificationJob: {
      findMany: async () =>
        mockState.finalJobs.map((j) => ({
          id: j.id,
          campaignId: j.campaignId,
          campaign: { workspaceId: j.workspaceId },
        })),
    },
  }),
}));

vi.mock("@/features/qualification/server/company-qualification-service", async () => {
  const actual = await vi.importActual<
    typeof import("@/features/qualification/server/company-qualification-service")
  >("@/features/qualification/server/company-qualification-service");
  return {
    ...actual,
    processCompanyQualificationChunk: async ({ jobId }: { jobId?: string }) => {
      if (jobId) mockState.processedCompanyIds.push(jobId);
      return {};
    },
  };
});

vi.mock("@/features/qualification/server/title-qualification-service", () => ({
  processTitleQualificationChunk: async ({ jobId }: { jobId?: string }) => {
    if (mockState.throwConflictOnTitle) {
      const { QualificationJobConflictError } = await vi.importActual<
        typeof import("@/features/qualification/server/company-qualification-service")
      >("@/features/qualification/server/company-qualification-service");
      throw new QualificationJobConflictError("Locked by browser chunk loop");
    }
    if (jobId) mockState.processedTitleIds.push(jobId);
    return {};
  },
}));

vi.mock("@/features/validation/server/post-fit-validation-service", () => ({
  processPostFitValidationChunk: async () => ({}),
}));

vi.mock("@/features/final/server/final-qualification-service", () => ({
  processFinalQualificationChunk: async () => ({}),
}));

import { GET, POST } from "@/app/api/internal/worker/tick/route";

describe("Internal scheduled worker tick authorization and execution", () => {
  beforeEach(() => {
    mockState.workerSecret = "test-cron-secret-12345";
    mockState.cronSecret = "";
    mockState.processedCompanyIds = [];
    mockState.processedTitleIds = [];
    mockState.throwConflictOnTitle = false;
  });

  it("returns 503 when neither WORKER_CRON_SECRET nor CRON_SECRET is configured", async () => {
    mockState.workerSecret = "";
    const res = await POST(
      new NextRequest("http://localhost:3000/api/internal/worker/tick", {
        method: "POST",
        headers: { Authorization: "Bearer anything" },
      })
    );
    expect(res.status).toBe(503);
  });

  it("rejects missing or invalid bearer tokens with 401", async () => {
    const resNoHeader = await GET(
      new NextRequest("http://localhost:3000/api/internal/worker/tick")
    );
    expect(resNoHeader.status).toBe(401);

    const resWrongToken = await POST(
      new NextRequest("http://localhost:3000/api/internal/worker/tick", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-secret" },
      })
    );
    expect(resWrongToken.status).toBe(401);
  });

  it("executes unlocked non-paused jobs with valid bearer token and skips lock conflicts safely", async () => {
    mockState.throwConflictOnTitle = true;

    const res = await GET(
      new NextRequest("http://localhost:3000/api/internal/worker/tick", {
        headers: { Authorization: "Bearer test-cron-secret-12345" },
      })
    );
    expect(res.status).toBe(200);

    const payload = (await res.json()) as {
      ok: boolean;
      data: {
        stages: {
          companyQualification: { inspected: number; advanced: number; conflictsSkipped: number };
          titleQualification: { inspected: number; advanced: number; conflictsSkipped: number };
        };
      };
    };

    expect(payload.ok).toBe(true);
    expect(mockState.processedCompanyIds).toEqual(["cjob_1"]);
    expect(payload.data.stages.companyQualification).toMatchObject({
      inspected: 1,
      advanced: 1,
      conflictsSkipped: 0,
    });
    expect(payload.data.stages.titleQualification).toMatchObject({
      inspected: 1,
      advanced: 0,
      conflictsSkipped: 1,
    });
  });
});
