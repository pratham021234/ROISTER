-- CreateEnum
CREATE TYPE "IcpAnalysisStatus" AS ENUM ('NOT_STARTED', 'PROCESSING', 'REVIEW_REQUIRED', 'APPROVED', 'FAILED');

-- CreateEnum
CREATE TYPE "EvaluationPromptType" AS ENUM ('COMPANY_FIT', 'TITLE_FIT');

-- CreateEnum
CREATE TYPE "PromptGenerationSource" AS ENUM ('AI_GENERATED', 'USER_EDITED', 'RESTORED');

-- CreateEnum
CREATE TYPE "PromptVersionStatus" AS ENUM ('DRAFT', 'APPROVED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PromptTestStatus" AS ENUM ('COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "IcpAnalysis" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "sourceDocumentId" TEXT,
    "status" "IcpAnalysisStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "rawExtraction" JSONB,
    "structuredExtraction" JSONB,
    "editedProfile" JSONB,
    "approvedProfile" JSONB,
    "model" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "IcpAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationPrompt" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "promptType" "EvaluationPromptType" NOT NULL,
    "activeVersionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EvaluationPrompt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationPromptVersion" (
    "id" TEXT NOT NULL,
    "evaluationPromptId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "structuredConfiguration" JSONB NOT NULL,
    "generationSource" "PromptGenerationSource" NOT NULL DEFAULT 'AI_GENERATED',
    "restoredFromVersion" INTEGER,
    "status" "PromptVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "model" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "EvaluationPromptVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromptTestRun" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "evaluationPromptVersionId" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "output" JSONB,
    "status" "PromptTestStatus" NOT NULL,
    "model" TEXT NOT NULL,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromptTestRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IcpAnalysis_campaignId_key" ON "IcpAnalysis"("campaignId");

-- CreateIndex
CREATE INDEX "IcpAnalysis_status_idx" ON "IcpAnalysis"("status");

-- CreateIndex
CREATE INDEX "EvaluationPrompt_campaignId_idx" ON "EvaluationPrompt"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluationPrompt_campaignId_promptType_key" ON "EvaluationPrompt"("campaignId", "promptType");

-- CreateIndex
CREATE INDEX "EvaluationPromptVersion_evaluationPromptId_status_idx" ON "EvaluationPromptVersion"("evaluationPromptId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluationPromptVersion_evaluationPromptId_version_key" ON "EvaluationPromptVersion"("evaluationPromptId", "version");

-- CreateIndex
CREATE INDEX "PromptTestRun_campaignId_createdAt_idx" ON "PromptTestRun"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "PromptTestRun_evaluationPromptVersionId_createdAt_idx" ON "PromptTestRun"("evaluationPromptVersionId", "createdAt");

-- AddForeignKey
ALTER TABLE "IcpAnalysis" ADD CONSTRAINT "IcpAnalysis_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationPrompt" ADD CONSTRAINT "EvaluationPrompt_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationPromptVersion" ADD CONSTRAINT "EvaluationPromptVersion_evaluationPromptId_fkey" FOREIGN KEY ("evaluationPromptId") REFERENCES "EvaluationPrompt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromptTestRun" ADD CONSTRAINT "PromptTestRun_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromptTestRun" ADD CONSTRAINT "PromptTestRun_evaluationPromptVersionId_fkey" FOREIGN KEY ("evaluationPromptVersionId") REFERENCES "EvaluationPromptVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
