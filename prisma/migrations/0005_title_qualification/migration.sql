-- CreateEnum
CREATE TYPE "TitleQualificationJobStatus" AS ENUM ('PENDING', 'RUNNING', 'PAUSED', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "TitleQualificationItemStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "TitleFitClassification" AS ENUM ('FIT', 'NO_FIT');

-- CreateTable
CREATE TABLE "TitleQualificationJob" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "companyQualificationJobId" TEXT NOT NULL,
    "promptVersionId" TEXT NOT NULL,
    "icpAnalysisId" TEXT NOT NULL,
    "icpSnapshot" JSONB NOT NULL,
    "status" "TitleQualificationJobStatus" NOT NULL DEFAULT 'PENDING',
    "totalEligibleLeads" INTEGER NOT NULL DEFAULT 0,
    "processedLeads" INTEGER NOT NULL DEFAULT 0,
    "fitCount" INTEGER NOT NULL DEFAULT 0,
    "noFitCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "batchSize" INTEGER NOT NULL DEFAULT 25,
    "currentBatch" INTEGER NOT NULL DEFAULT 0,
    "lastCompletedCheckpoint" INTEGER NOT NULL DEFAULT 0,
    "activeLockId" TEXT,
    "lockExpiresAt" TIMESTAMP(3),
    "pauseRequested" BOOLEAN NOT NULL DEFAULT false,
    "cancelRequested" BOOLEAN NOT NULL DEFAULT false,
    "errorSummary" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TitleQualificationJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TitleQualification" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "companyIdentityId" TEXT NOT NULL,
    "companyQualificationId" TEXT NOT NULL,
    "promptVersionId" TEXT NOT NULL,
    "sequenceNumber" INTEGER NOT NULL,
    "status" "TitleQualificationItemStatus" NOT NULL DEFAULT 'PENDING',
    "originalJobTitle" TEXT NOT NULL,
    "evaluatedTitle" TEXT NOT NULL,
    "evaluationContextKey" TEXT NOT NULL,
    "classification" "TitleFitClassification",
    "matchedDecisionMakerCategory" TEXT,
    "reasoningSummary" TEXT,
    "supportingEvidence" JSONB,
    "uncertaintyNotes" TEXT,
    "reusedFromId" TEXT,
    "rawOutput" JSONB,
    "model" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "evaluatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TitleQualification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TitleQualificationJob_campaignId_createdAt_idx" ON "TitleQualificationJob"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "TitleQualificationJob_status_idx" ON "TitleQualificationJob"("status");

-- CreateIndex
CREATE INDEX "TitleQualificationJob_companyQualificationJobId_idx" ON "TitleQualificationJob"("companyQualificationJobId");

-- CreateIndex
CREATE INDEX "TitleQualification_jobId_status_sequenceNumber_idx" ON "TitleQualification"("jobId", "status", "sequenceNumber");

-- CreateIndex
CREATE INDEX "TitleQualification_jobId_evaluationContextKey_status_idx" ON "TitleQualification"("jobId", "evaluationContextKey", "status");

-- CreateIndex
CREATE INDEX "TitleQualification_campaignId_classification_idx" ON "TitleQualification"("campaignId", "classification");

-- CreateIndex
CREATE INDEX "TitleQualification_campaignId_jobId_idx" ON "TitleQualification"("campaignId", "jobId");

-- CreateIndex
CREATE INDEX "TitleQualification_leadId_idx" ON "TitleQualification"("leadId");

-- CreateIndex
CREATE INDEX "TitleQualification_promptVersionId_idx" ON "TitleQualification"("promptVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "TitleQualification_jobId_leadId_key" ON "TitleQualification"("jobId", "leadId");

-- AddForeignKey
ALTER TABLE "TitleQualificationJob" ADD CONSTRAINT "TitleQualificationJob_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TitleQualificationJob" ADD CONSTRAINT "TitleQualificationJob_companyQualificationJobId_fkey" FOREIGN KEY ("companyQualificationJobId") REFERENCES "CompanyQualificationJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TitleQualificationJob" ADD CONSTRAINT "TitleQualificationJob_promptVersionId_fkey" FOREIGN KEY ("promptVersionId") REFERENCES "EvaluationPromptVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TitleQualification" ADD CONSTRAINT "TitleQualification_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TitleQualification" ADD CONSTRAINT "TitleQualification_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "TitleQualificationJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TitleQualification" ADD CONSTRAINT "TitleQualification_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TitleQualification" ADD CONSTRAINT "TitleQualification_companyIdentityId_fkey" FOREIGN KEY ("companyIdentityId") REFERENCES "CompanyIdentity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TitleQualification" ADD CONSTRAINT "TitleQualification_companyQualificationId_fkey" FOREIGN KEY ("companyQualificationId") REFERENCES "CompanyQualification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TitleQualification" ADD CONSTRAINT "TitleQualification_promptVersionId_fkey" FOREIGN KEY ("promptVersionId") REFERENCES "EvaluationPromptVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
