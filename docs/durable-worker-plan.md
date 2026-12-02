# Durable Worker & Async Ingestion Integration Plan

## Current Execution Boundary

In Prompt 1, `POST /api/campaigns/[campaignId]/imports` calls `executeImportJobById(importJobId)` synchronously inside the Next.js Route Handler lifecycle.

This is suitable for moderate CSV files and local development, but on Vercel serverless functions (10s–60s default execution timeouts), importing 10,000+ rows or running downstream Gemini AI qualification batches requires durable asynchronous orchestration.

## Existing Recovery Primitives Already Built

1. **Lease Locking (`ImportJob.activeLockId`, `ImportJob.lockExpiresAt`)**:
   - Atomic `updateMany` compare-and-set prevents two requests/workers from processing the same `ImportJob` concurrently (`409 Conflict`).
   - 5-minute lease TTL allows automatic recovery if a worker crashes mid-run without calling `releaseLock`.
2. **Batch Idempotency (`ImportBatch.idempotencyKey`, `Lead @@unique([importJobId, sourceRowNumber])`)**:
   - Each chunk uses `${importJobId}:batch:${batchNumber}` inside a single PostgreSQL `$transaction` with `createMany({ skipDuplicates: true })`.
   - Re-running a completed batch is a zero-write no-op.
3. **Checkpoint Persistence (`ImportJob.lastCompletedCheckpoint`, `ImportJob.currentBatch`)**:
   - Advances monotonically only when a batch transaction commits.
   - Resuming a `FAILED` or `PAUSED` job seeds `seenEmails` from committed `VALID` rows in that `importJobId` and skips batches where `endRow <= lastCompletedCheckpoint`.

## Target Durable Worker Architecture (Inngest / Trigger.dev / QStash)

1. **Enqueue Only in API Route**:
   - `POST /api/campaigns/[campaignId]/imports` creates a `PENDING` `ImportJob` row and publishes an event `{ importJobId, campaignId }` to the durable queue, returning `202 Accepted` immediately.
2. **Step-Based Chunk Execution**:
   - Worker opens `storage.getObjectStream(file.storageKey)` and executes bounded chunks (e.g. `batchSize = 250`, or `1,000` rows per durable step invocation using byte-offset/row-window cursors).
   - Each step calls `runCsvImportPipeline` or a bounded slice, renewing `lockExpiresAt` per batch commit.
3. **Cooperative Pause / Cancel**:
   - Adding a `PAUSE_REQUESTED` status check between batches allows clean user-initiated stop/resume without losing committed rows or corrupting counts.
4. **Live Progress Polling / SSE**:
   - Client polls `GET /api/campaigns/[campaignId]/imports/[importJobId]` (already implemented) to display real persisted `processedRows`, `currentBatch`, `lastCompletedCheckpoint`, and `status`.
