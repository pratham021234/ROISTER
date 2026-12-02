-- CreateEnum
CREATE TYPE "CompanyQualificationJobStatus" AS ENUM ('PENDING', 'RUNNING', 'PAUSED', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "CompanyQualificationItemStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "CompanyFitStatus" AS ENUM ('STRONG_FIT', 'POTENTIAL_FIT', 'POOR_FIT', 'INSUFFICIENT_INFORMATION');

-- CreateEnum
CREATE TYPE "CompanyFitConfidence" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "companyIdentityId" TEXT;

-- CreateTable
CREATE TABLE "CompanyIdentity" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "importJobId" TEXT NOT NULL,
    "identityKey" TEXT NOT NULL,
    "normalizedName" TEXT,
    "normalizedDomain" TEXT,
    "originalName" TEXT,
    "originalDomain" TEXT,
    "industry" TEXT,
    "employeeCount" TEXT,
    "revenue" TEXT,
    "location" TEXT,
    "companyDescription" TEXT,
    "sourceData" JSONB,
    "contactCount" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyQualificationJob" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "importJobId" TEXT NOT NULL,
    "promptVersionId" TEXT NOT NULL,
    "icpAnalysisId" TEXT NOT NULL,
    "icpSnapshot" JSONB NOT NULL,
    "status" "CompanyQualificationJobStatus" NOT NULL DEFAULT 'PENDING',
    "totalCompanies" INTEGER NOT NULL DEFAULT 0,
    "processedCompanies" INTEGER NOT NULL DEFAULT 0,
    "successfulCompanies" INTEGER NOT NULL DEFAULT 0,
    "failedCompanies" INTEGER NOT NULL DEFAULT 0,
    "batchSize" INTEGER NOT NULL DEFAULT 10,
    "currentBatch" INTEGER NOT NULL DEFAULT 0,
    "lastCompletedCheckpoint" INTEGER NOT NULL DEFAULT 0,
    "activeLockId" TEXT,
    "lockExpiresAt" TIMESTAMP(3),
    "cancelRequested" BOOLEAN NOT NULL DEFAULT false,
    "errorSummary" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyQualificationJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyQualification" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "companyIdentityId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "promptVersionId" TEXT NOT NULL,
    "sequenceNumber" INTEGER NOT NULL,
    "status" "CompanyQualificationItemStatus" NOT NULL DEFAULT 'PENDING',
    "fitStatus" "CompanyFitStatus",
    "score" INTEGER,
    "confidence" "CompanyFitConfidence",
    "verdict" TEXT,
    "reasoningSummary" TEXT,
    "keySignal" TEXT,
    "criterionEvaluations" JSONB,
    "positiveSignals" JSONB,
    "negativeSignals" JSONB,
    "missingInformation" JSONB,
    "supportingEvidence" JSONB,
    "disqualificationReasons" JSONB,
    "uncertaintyNotes" TEXT,
    "rawOutput" JSONB,
    "model" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "evaluatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyQualification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lead_companyIdentityId_idx" ON "Lead"("companyIdentityId");

-- CreateIndex
CREATE INDEX "CompanyIdentity_campaignId_normalizedDomain_idx" ON "CompanyIdentity"("campaignId", "normalizedDomain");

-- CreateIndex
CREATE INDEX "CompanyIdentity_campaignId_normalizedName_idx" ON "CompanyIdentity"("campaignId", "normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyIdentity_campaignId_importJobId_identityKey_key" ON "CompanyIdentity"("campaignId", "importJobId", "identityKey");

-- CreateIndex
CREATE INDEX "CompanyQualificationJob_campaignId_createdAt_idx" ON "CompanyQualificationJob"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "CompanyQualificationJob_status_idx" ON "CompanyQualificationJob"("status");

-- CreateIndex
CREATE INDEX "CompanyQualification_jobId_status_sequenceNumber_idx" ON "CompanyQualification"("jobId", "status", "sequenceNumber");

-- CreateIndex
CREATE INDEX "CompanyQualification_campaignId_fitStatus_idx" ON "CompanyQualification"("campaignId", "fitStatus");

-- CreateIndex
CREATE INDEX "CompanyQualification_campaignId_jobId_idx" ON "CompanyQualification"("campaignId", "jobId");

-- CreateIndex
CREATE INDEX "CompanyQualification_promptVersionId_idx" ON "CompanyQualification"("promptVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyQualification_jobId_companyIdentityId_key" ON "CompanyQualification"("jobId", "companyIdentityId");

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_companyIdentityId_fkey" FOREIGN KEY ("companyIdentityId") REFERENCES "CompanyIdentity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyIdentity" ADD CONSTRAINT "CompanyIdentity_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyQualificationJob" ADD CONSTRAINT "CompanyQualificationJob_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyQualificationJob" ADD CONSTRAINT "CompanyQualificationJob_promptVersionId_fkey" FOREIGN KEY ("promptVersionId") REFERENCES "EvaluationPromptVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyQualification" ADD CONSTRAINT "CompanyQualification_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyQualification" ADD CONSTRAINT "CompanyQualification_companyIdentityId_fkey" FOREIGN KEY ("companyIdentityId") REFERENCES "CompanyIdentity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyQualification" ADD CONSTRAINT "CompanyQualification_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "CompanyQualificationJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyQualification" ADD CONSTRAINT "CompanyQualification_promptVersionId_fkey" FOREIGN KEY ("promptVersionId") REFERENCES "EvaluationPromptVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
