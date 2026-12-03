-- CreateEnum
CREATE TYPE "PostFitValidationJobStatus" AS ENUM ('PENDING', 'RUNNING', 'PAUSED', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "PostFitValidationItemStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "PostFitOverallStatus" AS ENUM ('PASSED', 'REJECTED', 'UNVERIFIABLE');

-- CreateEnum
CREATE TYPE "PersonalEmailCheckResult" AS ENUM ('CORPORATE_EMAIL', 'PERSONAL_EMAIL_REJECTED', 'PERSONAL_DOMAIN_EXCEPTION', 'INVALID_EMAIL');

-- CreateEnum
CREATE TYPE "DomainMatchCheckResult" AS ENUM ('EXACT_MATCH', 'SUBDOMAIN_MATCH', 'CROSS_TLD_MATCH', 'MISMATCH', 'UNVERIFIABLE');

-- CreateTable
CREATE TABLE "PostFitValidationJob" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "companyQualificationJobId" TEXT NOT NULL,
    "titleQualificationJobId" TEXT NOT NULL,
    "status" "PostFitValidationJobStatus" NOT NULL DEFAULT 'PENDING',
    "totalEligibleLeads" INTEGER NOT NULL DEFAULT 0,
    "processedLeads" INTEGER NOT NULL DEFAULT 0,
    "passedCount" INTEGER NOT NULL DEFAULT 0,
    "rejectedPersonalEmailCount" INTEGER NOT NULL DEFAULT 0,
    "rejectedDomainMismatchCount" INTEGER NOT NULL DEFAULT 0,
    "unverifiableCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "batchSize" INTEGER NOT NULL DEFAULT 100,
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

    CONSTRAINT "PostFitValidationJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostFitValidation" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "companyIdentityId" TEXT NOT NULL,
    "companyQualificationId" TEXT NOT NULL,
    "titleQualificationId" TEXT NOT NULL,
    "sequenceNumber" INTEGER NOT NULL,
    "status" "PostFitValidationItemStatus" NOT NULL DEFAULT 'PENDING',
    "originalEmail" TEXT NOT NULL,
    "emailDomain" TEXT,
    "originalCompanyDomain" TEXT,
    "normalizedCompanyDomain" TEXT,
    "personalEmailResult" "PersonalEmailCheckResult",
    "domainMatchResult" "DomainMatchCheckResult",
    "domainMatchExplanation" TEXT,
    "originalPersonName" TEXT,
    "cleanedPersonName" TEXT,
    "personNameCleanNotes" TEXT,
    "originalCompanyName" TEXT,
    "cleanedCompanyName" TEXT,
    "companyNameCleanNotes" TEXT,
    "overallStatus" "PostFitOverallStatus",
    "rejectionReason" TEXT,
    "checkDetails" JSONB,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "validatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostFitValidation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PostFitValidationJob_campaignId_createdAt_idx" ON "PostFitValidationJob"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "PostFitValidationJob_status_idx" ON "PostFitValidationJob"("status");

-- CreateIndex
CREATE INDEX "PostFitValidationJob_titleQualificationJobId_idx" ON "PostFitValidationJob"("titleQualificationJobId");

-- CreateIndex
CREATE INDEX "PostFitValidation_jobId_status_sequenceNumber_idx" ON "PostFitValidation"("jobId", "status", "sequenceNumber");

-- CreateIndex
CREATE INDEX "PostFitValidation_campaignId_overallStatus_idx" ON "PostFitValidation"("campaignId", "overallStatus");

-- CreateIndex
CREATE INDEX "PostFitValidation_campaignId_jobId_idx" ON "PostFitValidation"("campaignId", "jobId");

-- CreateIndex
CREATE INDEX "PostFitValidation_jobId_overallStatus_rejectionReason_idx" ON "PostFitValidation"("jobId", "overallStatus", "rejectionReason");

-- CreateIndex
CREATE INDEX "PostFitValidation_leadId_idx" ON "PostFitValidation"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "PostFitValidation_jobId_leadId_key" ON "PostFitValidation"("jobId", "leadId");

-- AddForeignKey
ALTER TABLE "PostFitValidationJob" ADD CONSTRAINT "PostFitValidationJob_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostFitValidationJob" ADD CONSTRAINT "PostFitValidationJob_companyQualificationJobId_fkey" FOREIGN KEY ("companyQualificationJobId") REFERENCES "CompanyQualificationJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostFitValidationJob" ADD CONSTRAINT "PostFitValidationJob_titleQualificationJobId_fkey" FOREIGN KEY ("titleQualificationJobId") REFERENCES "TitleQualificationJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostFitValidation" ADD CONSTRAINT "PostFitValidation_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostFitValidation" ADD CONSTRAINT "PostFitValidation_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "PostFitValidationJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostFitValidation" ADD CONSTRAINT "PostFitValidation_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostFitValidation" ADD CONSTRAINT "PostFitValidation_companyIdentityId_fkey" FOREIGN KEY ("companyIdentityId") REFERENCES "CompanyIdentity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostFitValidation" ADD CONSTRAINT "PostFitValidation_companyQualificationId_fkey" FOREIGN KEY ("companyQualificationId") REFERENCES "CompanyQualification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostFitValidation" ADD CONSTRAINT "PostFitValidation_titleQualificationId_fkey" FOREIGN KEY ("titleQualificationId") REFERENCES "TitleQualification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
