import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  ImportConcurrencyError,
  runCsvImportPipeline,
  type ImportBatchPersistenceInput,
  type ImportPersistencePort,
} from "@/services/imports/import-runner";
import type { ImportJobStatus } from "@/types";

function createInMemoryPersistence(options?: { failOnBatchNumberOnce?: number }) {
  let lockId: string | null = null;
  let status: ImportJobStatus = "PENDING";
  let lastCheckpoint = 0;
  let totalRows = 0;
  let processedRows = 0;
  let validCount = 0;
  let duplicateCount = 0;
  let failedOnce = false;

  const completedBatches = new Set<string>();
  const leadsByRow = new Map<number, { emailNormalized: string | null; status: string }>();
  const batchErrors: Array<{ batchNumber: number; message: string }> = [];

  const port: ImportPersistencePort = {
    async acquireLock(_jobId, nextLockId) {
      if (lockId !== null) return false;
      lockId = nextLockId;
      return true;
    },
    async releaseLock(_jobId, currentLockId) {
      if (lockId === currentLockId) {
        lockId = null;
      }
    },
    async markRunning() {
      status = "RUNNING";
    },
    async getExistingValidEmails() {
      const set = new Set<string>();
      for (const lead of leadsByRow.values()) {
        if (lead.status === "VALID" && lead.emailNormalized) {
          set.add(lead.emailNormalized);
        }
      }
      return set;
    },
    async isBatchCompleted(idempotencyKey) {
      return completedBatches.has(idempotencyKey);
    },
    async persistBatch(input: ImportBatchPersistenceInput) {
      if (completedBatches.has(input.idempotencyKey)) {
        return { skipped: true };
      }

      if (options?.failOnBatchNumberOnce === input.batchNumber && !failedOnce) {
        failedOnce = true;
        throw new Error("Simulated transient database error on batch 2");
      }

      for (const lead of input.leads) {
        if (!leadsByRow.has(lead.sourceRowNumber)) {
          leadsByRow.set(lead.sourceRowNumber, {
            emailNormalized: lead.emailNormalized,
            status: lead.preprocessingStatus,
          });
        }
      }

      completedBatches.add(input.idempotencyKey);
      processedRows += input.leads.length + input.rowErrors.length;
      validCount += input.validDelta;
      duplicateCount += input.duplicateEmailDelta;
      lastCheckpoint = input.endRow;
      return { skipped: false };
    },
    async recordBatchFailure(_jobId, batchNumber, _key, _start, _end, errorMessage) {
      batchErrors.push({ batchNumber, message: errorMessage });
    },
    async markCompleted(_jobId, _campaignId, finalTotalRows) {
      status = "COMPLETED";
      totalRows = finalTotalRows;
    },
    async markFailed() {
      status = "FAILED";
    },
  };

  return {
    port,
    getState: () => ({
      status,
      lastCheckpoint,
      totalRows,
      processedRows,
      validCount,
      duplicateCount,
      leadCount: leadsByRow.size,
      completedBatches: new Set(completedBatches),
      batchErrors,
    }),
  };
}

function makeCsvBuffer(rowCount: number): Buffer {
  const lines = ["email,company"];
  for (let i = 1; i <= rowCount; i++) {
    lines.push(`user${i}@example.com,Company ${i}`);
  }
  return Buffer.from(lines.join("\n"), "utf8");
}

describe("Import reliability, checkpoint recovery, and batch idempotency", () => {
  it("recovers from partial batch failure without duplicating already-committed batches", async () => {
    const csvBuffer = makeCsvBuffer(6);
    const sim = createInMemoryPersistence({ failOnBatchNumberOnce: 2 });

    await expect(
      runCsvImportPipeline({
        job: {
          id: "job_1",
          campaignId: "cmp_1",
          fileId: "file_1",
          status: "PENDING",
          batchSize: 2,
          lastCompletedCheckpoint: 0,
          headerMapping: null,
        },
        stream: Readable.from([csvBuffer]),
        persistence: sim.port,
      })
    ).rejects.toThrowError(/Simulated transient database error/);

    // Batch 1 (rows 2-3) was committed, job must be FAILED (not COMPLETED), checkpoint = 3
    const midState = sim.getState();
    expect(midState.status).toBe("FAILED");
    expect(midState.lastCheckpoint).toBe(3);
    expect(midState.leadCount).toBe(2);
    expect(midState.batchErrors).toHaveLength(1);
    expect(midState.batchErrors[0]?.batchNumber).toBe(2);

    // Resume from checkpoint = 3
    const resumeResult = await runCsvImportPipeline({
      job: {
        id: "job_1",
        campaignId: "cmp_1",
        fileId: "file_1",
        status: "FAILED",
        batchSize: 2,
        lastCompletedCheckpoint: midState.lastCheckpoint,
        headerMapping: null,
      },
      stream: Readable.from([csvBuffer]),
      persistence: sim.port,
    });

    expect(resumeResult.batchesSkipped).toBe(1);
    expect(resumeResult.batchesPersisted).toBe(2);
    expect(resumeResult.lastCompletedCheckpoint).toBe(7);

    const finalState = sim.getState();
    expect(finalState.status).toBe("COMPLETED");
    expect(finalState.totalRows).toBe(6);
    expect(finalState.leadCount).toBe(6);
    expect(finalState.processedRows).toBe(6);
    expect(finalState.validCount).toBe(6);
  });

  it("skips duplicate batch submissions using idempotency keys", async () => {
    const csvBuffer = makeCsvBuffer(4);
    const sim = createInMemoryPersistence();

    const firstRun = await runCsvImportPipeline({
      job: {
        id: "job_dup",
        campaignId: "cmp_1",
        fileId: "file_1",
        status: "PENDING",
        batchSize: 2,
        lastCompletedCheckpoint: 0,
        headerMapping: null,
      },
      stream: Readable.from([csvBuffer]),
      persistence: sim.port,
    });

    expect(firstRun.batchesPersisted).toBe(2);
    expect(firstRun.batchesSkipped).toBe(0);

    // Re-running with checkpoint 0 still skips completed batches via idempotencyKey
    const secondRun = await runCsvImportPipeline({
      job: {
        id: "job_dup",
        campaignId: "cmp_1",
        fileId: "file_1",
        status: "FAILED",
        batchSize: 2,
        lastCompletedCheckpoint: 0,
        headerMapping: null,
      },
      stream: Readable.from([csvBuffer]),
      persistence: sim.port,
    });

    expect(secondRun.batchesPersisted).toBe(0);
    expect(secondRun.batchesSkipped).toBe(2);
    expect(sim.getState().leadCount).toBe(4);
    expect(sim.getState().processedRows).toBe(4);
  });

  it("prevents concurrent execution when a job lock is already held", async () => {
    const csvBuffer = makeCsvBuffer(2);
    const sim = createInMemoryPersistence();
    await sim.port.acquireLock("job_locked", "worker-A", 60_000);

    await expect(
      runCsvImportPipeline({
        job: {
          id: "job_locked",
          campaignId: "cmp_1",
          fileId: "file_1",
          status: "RUNNING",
          batchSize: 2,
          lastCompletedCheckpoint: 0,
          headerMapping: null,
        },
        stream: Readable.from([csvBuffer]),
        persistence: sim.port,
      })
    ).rejects.toThrowError(ImportConcurrencyError);
  });
});
