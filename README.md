# roister. — Outbound Lead Qualification Platform

**roister.** is a production-conscious B2B outbound lead qualification and data hygiene workspace built with Next.js App Router, TypeScript strict mode, PostgreSQL (Neon), Prisma ORM, and Google Gemini. It transforms raw outbound lead CSVs and Ideal Customer Profile (ICP) PDFs into verified, cleaned, and auditably qualified lead lists ready for CSV export.

---

## 1. Project Overview & Problem Statement

Outbound sales teams frequently import thousands of raw contacts from mixed data sources alongside unstructured ICP documents. Filtering those leads manually introduces inconsistent company/title judgment, personal mailbox bounces, mismatched corporate domains, and messy salutations or legal suffixes.

**roister.** solves this end to end through a sequential, auditable, checkpointed pipeline:

1. Streamed CSV lead ingestion & deterministic email hygiene preprocessing.
2. ICP PDF extraction, AI-assisted structured profile synthesis, and user approval.
3. Editable, version-locked Company Fit and Title Fit prompts with a structured testing playground.
4. Resumable, lease-locked Company Fit qualification (`STRONG_FIT`, `POTENTIAL_FIT`, `POOR_FIT`, `INSUFFICIENT_INFORMATION`).
5. Resumable, safe-reused binary Title Fit qualification (`FIT`, `NO_FIT`).
6. Deterministic Post-Fit validation (personal mailbox rejection, cross-TLD/subdomain domain verification, person/company name cleaning).
7. Frozen Final Qualified Leads snapshots, full funnel reconciliation, and formula-injection-safe CSV streaming export.

---

## 2. Architecture Overview

```mermaid
flowchart TD
    UI["Next.js 16 App Router UI (Fraunces + Figtree Editorial Workspace)"]
    API["Workspace-Scoped Campaign API Routes (Single-Workspace Mode, Zod Validated)"]
    Worker["Scheduled / Cron Worker Endpoint (/api/internal/worker/tick, Bearer Protected)"]
    Storage["Storage Abstraction (Private Vercel Blob / Local Dev Storage)"]
    Gemini["Google Gemini 2.5 Flash (Structured JSON Schema + Tag Isolation)"]
    Postgres["Neon PostgreSQL + Prisma 7 ORM (Pool + Pooled/Direct URLs)"]

    UI --> API
    Worker --> API
    API --> Storage
    API --> Gemini
    API --> Postgres
```

### Key Architectural Boundaries

- **Workspace & Campaign Scoping**: All server handlers resolve workspace context via `requireWorkspaceContext()` (`lib/auth.ts`) and scope queries via `requireCampaignForWorkspace()` (`404` on missing or foreign workspace campaigns). Note: authentication middleware is not yet enabled; `getCurrentSession()` currently resolves to `"default-workspace"`.
- **Private Storage Abstraction (`services/storage/`)**: Uses private Vercel Blob (`access: "private"`) in Vercel deployments (`VERCEL=1` / `STORAGE_PROVIDER=vercel-blob`) and `.data/uploads` locally. Storage tokens never reach browser clients.
- **Database Pooling (`lib/db.ts`)**: Uses `pg` + `@prisma/adapter-pg` with pooled `DATABASE_URL` cached cleanly across runtime invocations (`max: 5`, `connectionTimeoutMillis: 10_000`) and direct `DIRECT_URL` in `prisma7.config.ts` for migrations.

---

## 3. Qualification Workflow & Funnel Pipeline

```mermaid
flowchart LR
    CSV["1. CSV Upload & Preprocessing (Blank / Malformed / Duplicate Email Rejected)"]
    PDF["2. ICP PDF Upload & Gemini Structured Extraction (User Approved)"]
    Prompt["3. Prompt Studio (Editable Version-Locked Company Fit & Title Fit Prompts)"]
    CompFit["4. Company Fit Engine (Deduplicated Accounts -> STRONG / POTENTIAL / POOR / INSUFFICIENT)"]
    TitleFit["5. Title Fit Engine (STRONG & POTENTIAL Fit Companies Only -> FIT / NO_FIT)"]
    PostFit["6. Post-Fit Validation & Cleaning (Personal Email / Domain Match / Name Cleaning)"]
    Final["7. Final Qualified Snapshot & Formula-Safe Streaming CSV Export"]

    CSV --> CompFit
    PDF --> Prompt
    Prompt --> CompFit
    CompFit --> TitleFit
    TitleFit --> PostFit
    PostFit --> Final
```

---

## 4. Core Capabilities & Logic

### A. Data Preprocessing (`services/csv/`, `services/validation/lead-preprocessing.ts`)

- Validates `.csv` file extensions, MIME types, binary payloads, and configurable size caps (`25 MB` CSV, `10 MB` ICP PDF).
- Streams CSV rows in bounded batches (`250` rows/chunk) using `csv-parse`, rejecting blank emails, malformed syntax, and duplicate emails (`VALID` vs rejected statuses) while preserving `originalData` JSON verbatim.

### B. ICP Intelligence & Prompt Studio (`features/intelligence/`, `features/prompts/`)

- Extracts PDF text via `unpdf` (`services/pdf/pdf-extractor.ts`).
- Analyzes ICP text with Gemini into a validated profile (`targetIndustries`, `companySignals`, `buyerPersonas`, `qualificationPriorities`, `ambiguities`, `evidence`) requiring explicit user approval before prompt generation/qualification.
- Generates **Company Fit** and **Title Fit** prompts as immutable versioned snapshots (`v1`, `v2`, ...) with prompt testing playground runs persisted in `PromptTestRun`.

### C. Company Fit Qualification (`services/company/`, `features/qualification/`)

- **Deterministic Deduplication (`deduplicateCompaniesFromLeads`)**: Normalizes domains (`domain:<host>`) as primary identity, exact trimmed lowercase names (`name:<name>`) when domain is absent, and lead-scoped fallback keys when both are missing. Links multiple contacts via `Lead.companyIdentityId`.
- **Centralized Score Boundaries**:
  - `STRONG_FIT`: `75–100`
  - `POTENTIAL_FIT`: `45–74`
  - `POOR_FIT`: `0–44`
  - `INSUFFICIENT_INFORMATION`: `score = null` (explicitly un-scored so missing evidence never appears as a low numeric score) with non-empty `missingInformation` and `confidence` kept separate (`LOW`/`MEDIUM`).
- Untrusted CSV payloads are enclosed in `<untrusted_company_data>` with tag-redaction against prompt injection.

### D. Title Fit Qualification (`services/title/`, `features/qualification/`)

- **Strict Eligibility**: Admits only `VALID` leads belonging to completed `STRONG_FIT` or `POTENTIAL_FIT` companies with usable non-placeholder job titles (`cleanJobTitle` filters blank/`N/A`/`none`/`---`).
- **Binary Classification Only**: Returns `FIT` or `NO_FIT` + `matchedDecisionMakerCategory` + supporting evidence and uncertainty notes (no numeric title scores; AI errors mark `FAILED` rather than silently coercing to `NO_FIT`).
- **Safe Deduplicated Reuse**: Matches exact `(evaluationContextKey)` hashes derived from canonical title, department, and company industry within the same locked job (`reusedFromId` recorded per lead for full auditability).

### E. Post-Fit Validation & Cleaning (`services/validation/`, `services/cleaning/`)

Admits only leads passing both Company Fit (`STRONG_FIT` / `POTENTIAL_FIT`) and Title Fit (`FIT`) from aligned campaign runs:

- **Personal Email Check (`PERSONAL_EMAIL_PROVIDERS`)**: Rejects `gmail.com`, `googlemail.com`, `yahoo.com`, `ymail.com`, `hotmail.com`, `outlook.com`, `live.com`, `msn.com`, `icloud.com`, `me.com`, `aol.com`, `protonmail.com`, and `proton.me` (`PERSONAL_EMAIL`), unless the company's own normalized domain equals that provider (`PERSONAL_DOMAIN_EXCEPTION`).
- **Company Domain Match (`compareCompanyAndEmailDomains`)**: Evaluates `EXACT_MATCH`, `SUBDOMAIN_MATCH` (supporting multi-label suffixes like `co.uk`, `com.au`, `co.jp`), conservative `CROSS_TLD_MATCH` (`rootName.length >= 3`, excluding personal email domains), `MISMATCH` (`DOMAIN_MISMATCH`), or `UNVERIFIABLE` (explicitly never auto-qualified).
- **Person Name Cleaning (`cleanPersonName`)**: Strips `Dr`, `Prof`, `Professor`, `Mr`, `Mrs`, `Ms`, `Miss`, `Sir` (with/without periods), emojis, and symbols while preserving valid letters, hyphens, and apostrophes; retains only the first remaining word when a prefix or symbol was removed and multiple words remain (e.g., `Dr. Mary Ann` → `Mary`, `Prof. John` → `John`, `Jane Smith` → `Jane Smith`).
- **Company Name Cleaning (`cleanCompanyName`)**: Strips trailing descriptive headlines (`Forceget Supply Chain Logistics - Powered by AI` → `Forceget Supply Chain Logistics`), resolves acronym-prefixed parenthetical aliases (`TFWW, Inc (TForce Worldwide)` → `TForce Worldwide`), and strips legal suffixes (`Ltd`, `Pte Ltd`, `Co Ltd`, `Inc`, `LLP`, `LLC`, `Limited`, `Incorporated`, handling commas/periods) without removing core brand words. Original names are never overwritten.

### F. Final Qualified Leads & CSV Export (`services/export/`, `features/final/`)

- Enforces strict consistency (`ImportJob` → `CompanyQualificationJob` → `TitleQualificationJob` → `PostFitValidationJob`) and freezes upstream prompt versions, classifications, reasoning, cleaned names, and funnel reconciliation counts into `FinalQualificationJob` and `FinalQualifiedLead`.
- **Streaming CSV Export (`GET /api/campaigns/[campaignId]/final/export`)**:
  - Exports only `COMPLETED` final runs (`409` otherwise).
  - Streams rows via `sequenceNumber > afterSequenceNumber` cursor batches (`200` rows/pull) to keep server memory bounded.
  - Protects against spreadsheet formula injection (`sanitizeSpreadsheetCell`) by prepending `'` when cells start with `=`, `+`, `-`, `@`, `\t`, `\r`, or any leading run of whitespace/ASCII control characters (`0x00–0x1F`, `0x7F`) followed by `=`, `+`, `-`, or `@`.

---

## 5. Database Model Overview

Schema defined in `prisma/schema.prisma` with sequential additive migrations (`0001_init` through `0007_final_qualified_leads`):

- **Core / Ingestion**: `Campaign`, `CampaignFile`, `IcpDocument`, `ImportJob`, `ImportBatch`, `Lead`, `ImportRowError`
- **ICP & Prompt Versioning**: `IcpAnalysis`, `EvaluationPrompt`, `EvaluationPromptVersion`, `PromptTestRun`
- **Company Fit**: `CompanyIdentity`, `CompanyQualificationJob`, `CompanyQualification`
- **Title Fit**: `TitleQualificationJob`, `TitleQualification`
- **Post-Fit Hygiene**: `PostFitValidationJob`, `PostFitValidation`
- **Final Export Snapshot**: `FinalQualificationJob`, `FinalQualifiedLead`

---

## 6. Processing Scale & Background Worker Strategy

All qualification engines (`Company`, `Title`, `Post-Fit`, `Final`) implement:

- **Atomic compare-and-set lease locks** (`activeLockId`, `lockExpiresAt`, 120s TTL) with orphaned `PROCESSING` item recovery on lease reclaim.
- **Lease-fenced commits** (`activeLockId === lockId`) inside PostgreSQL transactions so stale workers cannot overwrite committed results.
- **Contiguous monotonic checkpoints** (`lastCompletedCheckpoint`) and DB-derived counters.
- **Pause vs. Cancel distinction** (`pauseRequested` pauses safely after in-flight items finish without losing progress; `cancelRequested` permanently terminates the run).
- **Scheduled Cron Endpoint (`GET`/`POST /api/internal/worker/tick`)**: Authenticated via `WORKER_CRON_SECRET` / `CRON_SECRET` (`crypto.timingSafeEqual`) to advance non-paused unlocked jobs across all stages. `vercel.json` sets `maxDuration: 60` seconds and includes a Hobby-safe daily sweep (`0 2 * * *`); for unattended sub-minute processing of large lists, configure `* * * * *` on Vercel Pro or invoke `POST /api/internal/worker/tick` from Upstash QStash / external scheduler.

---

## 7. Local Development & Testing

### Environment Setup

Copy `.env.example` to `.env` and populate credentials:

```bash
cp .env.example .env
```

See `.env.example` for all supported variables (`DATABASE_URL`, `DIRECT_URL`, `STORAGE_PROVIDER`, `BLOB_READ_WRITE_TOKEN`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `WORKER_CRON_SECRET`, `CRON_SECRET`, `AUTH_SECRET`).

### Commands

```bash
# Install dependencies & generate Prisma Client
npm install
npx prisma generate

# Apply database migrations (requires DATABASE_URL / DIRECT_URL)
npx prisma migrate deploy

# Start local dev server
npm run dev

# Verification suite
npm run format:check
npm run typecheck
npm run lint
npm test
npm run build
```

---

## 8. Production Deployment Instructions (Neon + Vercel)

1. Provision a **Neon PostgreSQL** database and note both the pooled (`DATABASE_URL`) and direct (`DIRECT_URL`) SSL connection strings.
2. Create a **Vercel Blob** store (private access) and copy `BLOB_READ_WRITE_TOKEN`.
3. Configure environment variables in Vercel Project Settings (`DATABASE_URL`, `DIRECT_URL`, `STORAGE_PROVIDER="vercel-blob"`, `BLOB_READ_WRITE_TOKEN`, `GEMINI_API_KEY`, `CRON_SECRET` / `WORKER_CRON_SECRET`, `NEXT_PUBLIC_APP_URL`).
4. Apply Prisma migrations safely against Neon:
   ```bash
   npx prisma migrate deploy
   ```
5. Deploy via Vercel (`vercel --prod` or connected Git repository).
6. Verify `/api/health` returns `status: "ok"` and test a synthetic campaign end to end.

---

## 9. Known Limitations & Integration Status

- **Live External Credentials & Deployment**: Automated tests in this repository validate orchestration, schema constraints, API routes, CSV export, and UI states using mocked Prisma DB and mocked Gemini transports. Live Neon execution, live Gemini `gemini-2.5-flash` responses, live private Vercel Blob uploads, and a deployed Vercel production URL remain unverified until real credentials and Vercel authentication are configured.
- **Authentication & Multi-Tenant Isolation**: `lib/auth.ts` defines the `WorkspaceSession` / `requireWorkspaceContext()` boundary (`AUTH_SECRET` reserved), but `getCurrentSession()` currently returns `null` so all 51 `/api/campaigns/**` endpoints execute under `"default-workspace"`. Active user authentication, login sessions, and multi-tenant isolation are not yet enabled.
- **ICP PDF Text Extraction (No OCR)**: `services/pdf/pdf-extractor.ts` parses text-based digital PDFs using `unpdf`. Scanned or image-only PDFs are classified as `NO_TEXT_OCR_REQUIRED` because OCR is not implemented.
- **Domain Verification Scope**: Company domain matching is deterministic without external DNS/WHOIS lookups; unrelated parent/subsidiary corporate domains or unresolvable websites are marked `MISMATCH` or `UNVERIFIABLE`.
- **CSV Formula Injection**: Prepending `'` prevents formula execution in Excel, LibreOffice Calc, and Google Sheets while preserving text, though third-party CSV viewers vary in whether leading apostrophes remain visible.
