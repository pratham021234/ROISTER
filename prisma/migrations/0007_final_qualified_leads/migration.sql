-- CreateEnum
CREATE TYPE "FinalQualificationJobStatus" AS ENUM ('PENDING', 'RUNNING', 'PAUSED', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "FinalQualificationItemStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "FinalQualificationDecision" AS ENUM ('QUALIFIED');

-- CreateTable
CREATE TABLE "FinalQualificationJob" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "importJobId" TEXT NOT NULL,
    "companyQualificationJobId" TEXT NOT NULL,
    "titleQualificationJobId" TEXT NOT NULL,
    "postFitValidationJobId" TEXT NOT NULL,
    "icpAnalysisId" TEXT NOT NULL,
    "companyPromptVersionId" TEXT NOT NULL,
    "companyPromptVersionNumber" INTEGER NOT NULL,
    "companyPromptName" TEXT NOT NULL,
    "titlePromptVersionId" TEXT NOT NULL,
    "titlePromptVersionNumber" INTEGER NOT NULL,
    "titlePromptName" TEXT NOT NULL,
    "funnelSnapshot" JSONB NOT NULL,
    "status" "FinalQualificationJobStatus" NOT NULL DEFAULT 'PENDING',
    "totalEligibleLeads" INTEGER NOT NULL DEFAULT 0,
    "processedLeads" INTEGER NOT NULL DEFAULT 0,
    "qualifiedCount" INTEGER NOT NULL DEFAULT 0,
    "excludedCount" INTEGER NOT NULL DEFAULT 0,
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

    CONSTRAINT "FinalQualificationJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinalQualifiedLead" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "importJobId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "companyQualificationId" TEXT NOT NULL,
    "titleQualificationId" TEXT NOT NULL,
    "postFitValidationId" TEXT NOT NULL,
    "sequenceNumber" INTEGER NOT NULL,
    "status" "FinalQualificationItemStatus" NOT NULL DEFAULT 'PENDING',
    "decision" "FinalQualificationDecision",
    "originalPersonName" TEXT,
    "cleanedPersonName" TEXT,
    "originalJobTitle" TEXT NOT NULL,
    "evaluatedJobTitle" TEXT NOT NULL,
    "originalCompanyName" TEXT,
    "cleanedCompanyName" TEXT,
    "email" TEXT NOT NULL,
    "emailDomain" TEXT,
    "companyDomain" TEXT,
    "companyFitStatus" "CompanyFitStatus" NOT NULL,
    "companyFitScore" INTEGER,
    "companyFitReasoning" TEXT,
    "titleFitClassification" "TitleFitClassification" NOT NULL,
    "matchedDecisionMakerCategory" TEXT,
    "titleFitReasoning" TEXT,
    "personalEmailResult" "PersonalEmailCheckResult" NOT NULL,
    "domainMatchResult" "DomainMatchCheckResult" NOT NULL,
    "domainMatchExplanation" TEXT,
    "postFitOverallStatus" "PostFitOverallStatus" NOT NULL,
    "companyPromptVersionId" TEXT NOT NULL,
    "companyPromptVersionNumber" INTEGER NOT NULL,
    "companyPromptName" TEXT NOT NULL,
    "titlePromptVersionId" TEXT NOT NULL,
    "titlePromptVersionNumber" INTEGER NOT NULL,
    "titlePromptName" TEXT NOT NULL,
    "auditMetadata" JSONB,
    "qualifiedAt" TIMESTAMP(3),
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinalQualifiedLead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FinalQualificationJob_campaignId_createdAt_idx" ON "FinalQualificationJob"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "FinalQualificationJob_status_idx" ON "FinalQualificationJob"("status");

-- CreateIndex
CREATE INDEX "FinalQualificationJob_postFitValidationJobId_idx" ON "FinalQualificationJob"("postFitValidationJobId");

-- CreateIndex
CREATE INDEX "FinalQualifiedLead_jobId_status_sequenceNumber_idx" ON "FinalQualifiedLead"("jobId", "status", "sequenceNumber");

-- CreateIndex
CREATE INDEX "FinalQualifiedLead_jobId_companyFitStatus_idx" ON "FinalQualifiedLead"("jobId", "companyFitStatus");

-- CreateIndex
CREATE INDEX "FinalQualifiedLead_campaignId_jobId_idx" ON "FinalQualifiedLead"("campaignId", "jobId");

-- CreateIndex
CREATE INDEX "FinalQualifiedLead_leadId_idx" ON "FinalQualifiedLead"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "FinalQualifiedLead_jobId_leadId_key" ON "FinalQualifiedLead"("jobId", "leadId");

-- AddForeignKey
ALTER TABLE "FinalQualificationJob" ADD CONSTRAINT "FinalQualificationJob_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalQualificationJob" ADD CONSTRAINT "FinalQualificationJob_companyQualificationJobId_fkey" FOREIGN KEY ("companyQualificationJobId") REFERENCES "CompanyQualificationJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalQualificationJob" ADD CONSTRAINT "FinalQualificationJob_titleQualificationJobId_fkey" FOREIGN KEY ("titleQualificationJobId") REFERENCES "TitleQualificationJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalQualificationJob" ADD CONSTRAINT "FinalQualificationJob_postFitValidationJobId_fkey" FOREIGN KEY ("postFitValidationJobId") REFERENCES "PostFitValidationJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalQualifiedLead" ADD CONSTRAINT "FinalQualifiedLead_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalQualifiedLead" ADD CONSTRAINT "FinalQualifiedLead_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "FinalQualificationJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalQualifiedLead" ADD CONSTRAINT "FinalQualifiedLead_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalQualifiedLead" ADD CONSTRAINT "FinalQualifiedLead_companyQualificationId_fkey" FOREIGN KEY ("companyQualificationId") REFERENCES "CompanyQualification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalQualifiedLead" ADD CONSTRAINT "FinalQualifiedLead_titleQualificationId_fkey" FOREIGN KEY ("titleQualificationId") REFERENCES "TitleQualification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalQualifiedLead" ADD CONSTRAINT "FinalQualifiedLead_postFitValidationId_fkey" FOREIGN KEY ("postFitValidationId") REFERENCES "PostFitValidation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
