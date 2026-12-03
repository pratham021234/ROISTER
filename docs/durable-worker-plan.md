# Durable Worker & Cron Tick Integration Guide

## Execution Model

Roister persists all stage progress, active leases, checkpoints, pause flags, and cancellation flags in PostgreSQL (`ImportJob`, `CompanyQualificationJob`, `TitleQualificationJob`, `PostFitValidationJob`, `FinalQualificationJob`).

1. **Interactive Chunk Loop (Browser-Driven)**:
   - Clicking **Start** or **Resume** in the UI triggers bounded chunk calls (`POST .../process`).
   - Safe for active user sessions; if the tab closes or a serverless request times out, the 120-second `lockExpiresAt` lease expires automatically and any orphaned `PROCESSING` items are reclaimed on the next invocation.
2. **Scheduled Background Worker (`GET`/`POST /api/internal/worker/tick`)**:
   - Implemented in `features/worker/server/cron-worker-service.ts` and `app/api/internal/worker/tick/route.ts`.
   - Authenticates strictly via `Authorization: Bearer <WORKER_CRON_SECRET | CRON_SECRET>` using constant-time SHA-256 digest comparison (`503` if unset, `401` if invalid).
   - Queries only active jobs (`status in ['PENDING', 'RUNNING']`, `pauseRequested = false`, `cancelRequested = false`) with a free or expired lease (`activeLockId IS NULL OR lockExpiresAt < now`), advancing bounded batches without bypassing pauses, cancellations, or active worker locks (`409` conflicts skipped cleanly).

## Vercel Cron vs. High-Frequency External Scheduler

- `vercel.json` configures `maxDuration: 60` seconds for API routes and includes a daily safety sweep (`0 2 * * *`) compatible with both Vercel Hobby and Pro plans.
- For sub-minute unattended draining of multi-thousand-lead campaigns on serverless infrastructure, upgrade the cron schedule to `* * * * *` (Vercel Pro) or trigger `POST /api/internal/worker/tick` every 30–60 seconds from Upstash QStash, Trigger.dev, GitHub Actions, or a long-lived container worker using `WORKER_CRON_SECRET`.
