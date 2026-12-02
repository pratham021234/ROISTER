import crypto from "node:crypto";
import type { Readable } from "node:stream";
import type { Prisma } from "@/lib/generated/prisma/client";
import { getDb } from "@/lib/db";
import { streamCsvInBatches, type CsvBatchPayload } from "@/services/csv/csv-parser";
import { getStorageProviderByType } from "@/services/storage";
import {
  preprocessLeadBatch,
  type PreprocessedLeadRecord,
} from "@/services/validation/lead-preprocessing";
import type { HeaderMapping, ImportJobStatus } from "@/types";

export class ImportConcurrencyError extends Error {
  constructor(message = "This import job is currently locked by another running batch.") {
    super(message);
    this.name = "ImportConcurrencyError";
  }
}

export class ImportNotFoundError extends Error {
  constructor(message = "Import job not found.") {
    super(message);
    this.name = "ImportNotFoundError";
  }
}

export interface PersistedImportJobRecord {
  id: string;
  campaignId: string;
  fileId: string | null;
  status: ImportJobStatus;
  batchSize: number;
  lastCompletedCheckpoint: number;
  headerMapping: HeaderMapping | null;
}

export interface ImportBatchPersistenceInput {
  importJobId: string;
  campaignId: string;
  batchNumber: number;
  idempotencyKey: string;
  startRow: number;
  endRow: number;
  leads: PreprocessedLeadRecord[];
  rowErrors: CsvBatchPayload["rowErrors"];
  blankEmailDelta: number;
  malformedEmailDelta: number;
  duplicateEmailDelta: number;
  validDelta: number;
}

export interface ImportPersistencePort {
  acquireLock(importJobId: string, lockId: string, leaseMs: number): Promise<boolean>;
  releaseLock(importJobId: string, lockId: string): Promise<void>;
  markRunning(
    importJobId: string,
    detectedHeaders?: string[],
    headerMapping?: HeaderMapping
  ): Promise<void>;
  getExistingValidEmails(importJobId: string): Promise<Set<string>>;
  isBatchCompleted(idempotencyKey: string): Promise<boolean>;
  persistBatch(input: ImportBatchPersistenceInput): Promise<{ skipped: boolean }>;
  recordBatchFailure(
    importJobId: string,
    batchNumber: number,
    idempotencyKey: string,
    startRow: number,
    endRow: number,
    errorMessage: string
  ): Promise<void>;
  markCompleted(importJobId: string, campaignId: string, totalRows: number): Promise<void>;
  markFailed(importJobId: string, campaignId: string, errorSummary: string): Promise<void>;
}

const LOCK_LEASE_MS = 5 * 60 * 1000;

export function createPrismaImportPersistence(): ImportPersistencePort {
  const db = getDb();

  return {
    async acquireLock(importJobId, lockId, leaseMs) {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + leaseMs);

      const updated = await db.importJob.updateMany({
        where: {
          id: importJobId,
          OR: [{ activeLockId: null }, { lockExpiresAt: { lt: now } }],
        },
        data: {
          activeLockId: lockId,
          lockExpiresAt: expiresAt,
        },
      });

      return updated.count === 1;
    },

    async releaseLock(importJobId, lockId) {
      await db.importJob.updateMany({
        where: { id: importJobId, activeLockId: lockId },
        data: { activeLockId: null, lockExpiresAt: null },
      });
    },

    async markRunning(importJobId, detectedHeaders, headerMapping) {
      const existing = await db.importJob.findUnique({
        where: { id: importJobId },
        select: { startedAt: true, campaignId: true },
      });
      if (!existing) {
        throw new ImportNotFoundError();
      }

      await db.$transaction([
        db.importJob.update({
          where: { id: importJobId },
          data: {
            status: "RUNNING",
            errorSummary: null,
            startedAt: existing.startedAt ?? new Date(),
            ...(detectedHeaders
              ? { detectedHeaders: detectedHeaders as Prisma.InputJsonValue }
              : {}),
            ...(headerMapping ? { headerMapping: headerMapping as Prisma.InputJsonValue } : {}),
          },
        }),
        db.campaign.update({
          where: { id: existing.campaignId },
          data: { status: "INGESTING" },
        }),
      ]);
    },

    async getExistingValidEmails(importJobId) {
      const existing = await db.lead.findMany({
        where: {
          importJobId,
          preprocessingStatus: "VALID",
          emailNormalized: { not: null },
        },
        select: { emailNormalized: true },
      });

      const set = new Set<string>();
      for (const row of existing) {
        if (row.emailNormalized) {
          set.add(row.emailNormalized);
        }
      }
      return set;
    },

    async isBatchCompleted(idempotencyKey) {
      const batch = await db.importBatch.findUnique({
        where: { idempotencyKey },
        select: { status: true },
      });
      return batch?.status === "COMPLETED";
    },

    async persistBatch(input) {
      return db.$transaction(async (tx) => {
        const existingBatch = await tx.importBatch.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          select: { id: true, status: true },
        });

        if (existingBatch?.status === "COMPLETED") {
          return { skipped: true };
        }

        const now = new Date();
        const batchRowCount = input.leads.length + input.rowErrors.length;

        if (existingBatch) {
          await tx.importBatch.update({
            where: { id: existingBatch.id },
            data: {
              status: "PROCESSING",
              rowCount: batchRowCount,
              errorMessage: null,
              startedAt: now,
            },
          });
        } else {
          await tx.importBatch.create({
            data: {
              importJobId: input.importJobId,
              batchNumber: input.batchNumber,
              idempotencyKey: input.idempotencyKey,
              startRow: input.startRow,
              endRow: input.endRow,
              rowCount: batchRowCount,
              status: "PROCESSING",
              startedAt: now,
            },
          });
        }

        if (input.leads.length > 0) {
          await tx.lead.createMany({
            data: input.leads.map((lead) => ({
              campaignId: input.campaignId,
              importJobId: input.importJobId,
              sourceRowNumber: lead.sourceRowNumber,
              originalData: lead.originalData as Prisma.InputJsonValue,
              normalizedData: lead.normalizedData as unknown as Prisma.InputJsonValue,
              firstName: lead.normalizedData.firstName,
              lastName: lead.normalizedData.lastName,
              fullName: lead.normalizedData.fullName,
              jobTitle: lead.normalizedData.jobTitle,
              companyName: lead.normalizedData.companyName,
              companyDomain: lead.normalizedData.companyDomain,
              email: lead.normalizedData.email,
              companyDescription: lead.normalizedData.companyDescription,
              industry: lead.normalizedData.industry,
              employeeCount: lead.normalizedData.employeeCount,
              location: lead.normalizedData.location,
              emailNormalized: lead.emailNormalized,
              preprocessingStatus: lead.preprocessingStatus,
              rejectionReason: lead.rejectionReason,
            })),
            skipDuplicates: true,
          });
        }

        if (input.rowErrors.length > 0) {
          await tx.importRowError.createMany({
            data: input.rowErrors.map((err) => ({
              importJobId: input.importJobId,
              sourceRowNumber: err.sourceRowNumber,
              errorCode: err.errorCode,
              errorMessage: err.errorMessage,
              originalRow: err.originalRow,
            })),
            skipDuplicates: true,
          });
        }

        await tx.importBatch.update({
          where: { idempotencyKey: input.idempotencyKey },
          data: {
            status: "COMPLETED",
            completedAt: new Date(),
          },
        });

        await tx.importJob.update({
          where: { id: input.importJobId },
          data: {
            processedRows: { increment: batchRowCount },
            acceptedRows: { increment: input.leads.length },
            failedRows: { increment: input.rowErrors.length },
            blankEmailCount: { increment: input.blankEmailDelta },
            malformedEmailCount: { increment: input.malformedEmailDelta },
            duplicateEmailCount: { increment: input.duplicateEmailDelta },
            remainingRows: { increment: input.validDelta },
            currentBatch: input.batchNumber,
            lastCompletedCheckpoint: input.endRow,
            lockExpiresAt: new Date(Date.now() + LOCK_LEASE_MS),
          },
        });

        return { skipped: false };
      });
    },

    async recordBatchFailure(
      importJobId,
      batchNumber,
      idempotencyKey,
      startRow,
      endRow,
      errorMessage
    ) {
      await db.importBatch.upsert({
        where: { idempotencyKey },
        update: {
          status: "FAILED",
          errorMessage,
        },
        create: {
          importJobId,
          batchNumber,
          idempotencyKey,
          startRow,
          endRow,
          rowCount: 0,
          status: "FAILED",
          errorMessage,
        },
      });
    },

    async markCompleted(importJobId, campaignId, totalRows) {
      await db.$transaction([
        db.importJob.update({
          where: { id: importJobId },
          data: {
            status: "COMPLETED",
            totalRows,
            completedAt: new Date(),
          },
        }),
        db.campaign.update({
          where: { id: campaignId },
          data: { status: "READY" },
        }),
      ]);
    },

    async markFailed(importJobId, campaignId, errorSummary) {
      await db.$transaction([
        db.importJob.update({
          where: { id: importJobId },
          data: {
            status: "FAILED",
            errorSummary,
          },
        }),
        db.campaign.update({
          where: { id: campaignId },
          data: { status: "FAILED" },
        }),
      ]);
    },
  };
}

export interface RunImportJobInput {
  job: PersistedImportJobRecord;
  stream: Readable;
  persistence: ImportPersistencePort;
}

export interface RunImportJobResult {
  totalRows: number;
  totalBatches: number;
  batchesPersisted: number;
  batchesSkipped: number;
  lastCompletedCheckpoint: number;
}

/**
 * Executes or resumes a bounded-batch CSV import with lease locking and batch idempotency.
 */
export async function runCsvImportPipeline(input: RunImportJobInput): Promise<RunImportJobResult> {
  const { job, stream, persistence } = input;
  if (job.status === "COMPLETED") {
    return {
      totalRows: 0,
      totalBatches: 0,
      batchesPersisted: 0,
      batchesSkipped: 0,
      lastCompletedCheckpoint: job.lastCompletedCheckpoint,
    };
  }

  const lockId = crypto.randomUUID();
  const acquired = await persistence.acquireLock(job.id, lockId, LOCK_LEASE_MS);

  if (!acquired) {
    throw new ImportConcurrencyError();
  }

  let batchesPersisted = 0;
  let batchesSkipped = 0;
  let lastCheckpoint = job.lastCompletedCheckpoint;

  try {
    const seenEmails = await persistence.getExistingValidEmails(job.id);
    let resolvedHeaderMapping: HeaderMapping = job.headerMapping ?? {};

    const streamResult = await streamCsvInBatches(stream, {
      batchSize: job.batchSize,
      explicitMapping: job.headerMapping ?? undefined,
      onHeaders: async (headers, mapping) => {
        resolvedHeaderMapping = mapping;
        await persistence.markRunning(job.id, headers, mapping);
      },
      onBatch: async (batch) => {
        const idempotencyKey = `${job.id}:batch:${batch.batchNumber}`;

        // Skip batches already persisted before an interruption or retry
        if (batch.endRow <= job.lastCompletedCheckpoint) {
          batchesSkipped += 1;
          return;
        }

        const alreadyDone = await persistence.isBatchCompleted(idempotencyKey);
        if (alreadyDone) {
          batchesSkipped += 1;
          return;
        }

        const summary = preprocessLeadBatch(batch.rows, resolvedHeaderMapping, seenEmails);

        try {
          const result = await persistence.persistBatch({
            importJobId: job.id,
            campaignId: job.campaignId,
            batchNumber: batch.batchNumber,
            idempotencyKey,
            startRow: batch.startRow,
            endRow: batch.endRow,
            leads: summary.records,
            rowErrors: batch.rowErrors,
            blankEmailDelta: summary.blankEmailCount,
            malformedEmailDelta: summary.malformedEmailCount,
            duplicateEmailDelta: summary.duplicateEmailCount,
            validDelta: summary.validCount,
          });

          if (result.skipped) {
            batchesSkipped += 1;
          } else {
            batchesPersisted += 1;
            lastCheckpoint = batch.endRow;
          }
        } catch (batchErr: unknown) {
          const message =
            batchErr instanceof Error ? batchErr.message : "Batch persistence failed.";
          await persistence.recordBatchFailure(
            job.id,
            batch.batchNumber,
            idempotencyKey,
            batch.startRow,
            batch.endRow,
            message
          );
          throw batchErr;
        }
      },
    });

    await persistence.markCompleted(job.id, job.campaignId, streamResult.totalDataRows);

    return {
      totalRows: streamResult.totalDataRows,
      totalBatches: streamResult.totalBatches,
      batchesPersisted,
      batchesSkipped,
      lastCompletedCheckpoint: lastCheckpoint,
    };
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "CSV import failed unexpectedly.";
    await persistence.markFailed(job.id, job.campaignId, errorMessage);
    throw err;
  } finally {
    await persistence.releaseLock(job.id, lockId);
  }
}

/**
 * Loads the persisted ImportJob and CampaignFile stream and executes the import pipeline.
 */
export async function executeImportJobById(importJobId: string): Promise<RunImportJobResult> {
  const db = getDb();
  const job = await db.importJob.findUnique({
    where: { id: importJobId },
    include: { file: true },
  });

  if (!job) {
    throw new ImportNotFoundError();
  }

  if (!job.file) {
    throw new Error("Import job has no associated CSV file.");
  }

  const storage = getStorageProviderByType(job.file.storageProvider);
  const stream = await storage.getObjectStream(job.file.storageKey);
  const persistence = createPrismaImportPersistence();

  return runCsvImportPipeline({
    job: {
      id: job.id,
      campaignId: job.campaignId,
      fileId: job.fileId,
      status: job.status,
      batchSize: job.batchSize,
      lastCompletedCheckpoint: job.lastCompletedCheckpoint,
      headerMapping: (job.headerMapping as HeaderMapping | null) ?? null,
    },
    stream,
    persistence,
  });
}
