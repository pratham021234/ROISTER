-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'INGESTING', 'READY', 'PROCESSING', 'PAUSED', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "CampaignFileType" AS ENUM ('LEADS_CSV', 'ICP_PDF');

-- CreateEnum
CREATE TYPE "StorageProvider" AS ENUM ('LOCAL', 'VERCEL_BLOB');

-- CreateEnum
CREATE TYPE "FileUploadStatus" AS ENUM ('PENDING', 'UPLOADED', 'FAILED', 'REPLACED');

-- CreateEnum
CREATE TYPE "IcpExtractionStatus" AS ENUM ('PENDING', 'EXTRACTED', 'NO_TEXT_OCR_REQUIRED', 'FAILED');

-- CreateEnum
CREATE TYPE "ImportJobStatus" AS ENUM ('PENDING', 'RUNNING', 'PAUSED', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ImportBatchStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "LeadPreprocessingStatus" AS ENUM ('VALID', 'REJECTED_BLANK_EMAIL', 'REJECTED_MALFORMED_EMAIL', 'REJECTED_DUPLICATE_EMAIL');

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT 'default-workspace',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignFile" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "fileType" "CampaignFileType" NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "storageProvider" "StorageProvider" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "checksumSha256" TEXT,
    "uploadStatus" "FileUploadStatus" NOT NULL DEFAULT 'UPLOADED',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IcpDocument" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "extractionStatus" "IcpExtractionStatus" NOT NULL DEFAULT 'PENDING',
    "extractedText" TEXT,
    "pageCount" INTEGER,
    "characterCount" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "extractedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IcpDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportJob" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "fileId" TEXT,
    "status" "ImportJobStatus" NOT NULL DEFAULT 'PENDING',
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "processedRows" INTEGER NOT NULL DEFAULT 0,
    "acceptedRows" INTEGER NOT NULL DEFAULT 0,
    "failedRows" INTEGER NOT NULL DEFAULT 0,
    "blankEmailCount" INTEGER NOT NULL DEFAULT 0,
    "malformedEmailCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateEmailCount" INTEGER NOT NULL DEFAULT 0,
    "remainingRows" INTEGER NOT NULL DEFAULT 0,
    "batchSize" INTEGER NOT NULL DEFAULT 250,
    "currentBatch" INTEGER NOT NULL DEFAULT 0,
    "lastCompletedCheckpoint" INTEGER NOT NULL DEFAULT 0,
    "detectedHeaders" JSONB,
    "headerMapping" JSONB,
    "activeLockId" TEXT,
    "lockExpiresAt" TIMESTAMP(3),
    "errorSummary" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL,
    "importJobId" TEXT NOT NULL,
    "batchNumber" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "startRow" INTEGER NOT NULL,
    "endRow" INTEGER NOT NULL,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "status" "ImportBatchStatus" NOT NULL DEFAULT 'PENDING',
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lead" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "importJobId" TEXT NOT NULL,
    "sourceRowNumber" INTEGER NOT NULL,
    "originalData" JSONB NOT NULL,
    "normalizedData" JSONB NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "fullName" TEXT,
    "jobTitle" TEXT,
    "companyName" TEXT,
    "companyDomain" TEXT,
    "email" TEXT,
    "companyDescription" TEXT,
    "industry" TEXT,
    "employeeCount" TEXT,
    "location" TEXT,
    "emailNormalized" TEXT,
    "preprocessingStatus" "LeadPreprocessingStatus" NOT NULL,
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportRowError" (
    "id" TEXT NOT NULL,
    "importJobId" TEXT NOT NULL,
    "sourceRowNumber" INTEGER NOT NULL,
    "errorCode" TEXT NOT NULL,
    "errorMessage" TEXT NOT NULL,
    "originalRow" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportRowError_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Campaign_workspaceId_createdAt_idx" ON "Campaign"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "Campaign_workspaceId_status_idx" ON "Campaign"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "CampaignFile_campaignId_fileType_isActive_idx" ON "CampaignFile"("campaignId", "fileType", "isActive");

-- CreateIndex
CREATE INDEX "CampaignFile_campaignId_createdAt_idx" ON "CampaignFile"("campaignId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "IcpDocument_fileId_key" ON "IcpDocument"("fileId");

-- CreateIndex
CREATE INDEX "IcpDocument_campaignId_extractionStatus_idx" ON "IcpDocument"("campaignId", "extractionStatus");

-- CreateIndex
CREATE INDEX "ImportJob_campaignId_createdAt_idx" ON "ImportJob"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "ImportJob_status_idx" ON "ImportJob"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ImportBatch_idempotencyKey_key" ON "ImportBatch"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ImportBatch_importJobId_status_idx" ON "ImportBatch"("importJobId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ImportBatch_importJobId_batchNumber_key" ON "ImportBatch"("importJobId", "batchNumber");

-- CreateIndex
CREATE INDEX "Lead_campaignId_preprocessingStatus_idx" ON "Lead"("campaignId", "preprocessingStatus");

-- CreateIndex
CREATE INDEX "Lead_campaignId_emailNormalized_idx" ON "Lead"("campaignId", "emailNormalized");

-- CreateIndex
CREATE INDEX "Lead_importJobId_preprocessingStatus_idx" ON "Lead"("importJobId", "preprocessingStatus");

-- CreateIndex
CREATE INDEX "Lead_campaignId_sourceRowNumber_idx" ON "Lead"("campaignId", "sourceRowNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_importJobId_sourceRowNumber_key" ON "Lead"("importJobId", "sourceRowNumber");

-- CreateIndex
CREATE INDEX "ImportRowError_importJobId_sourceRowNumber_idx" ON "ImportRowError"("importJobId", "sourceRowNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ImportRowError_importJobId_sourceRowNumber_key" ON "ImportRowError"("importJobId", "sourceRowNumber");

-- AddForeignKey
ALTER TABLE "CampaignFile" ADD CONSTRAINT "CampaignFile_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IcpDocument" ADD CONSTRAINT "IcpDocument_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IcpDocument" ADD CONSTRAINT "IcpDocument_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "CampaignFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "CampaignFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_importJobId_fkey" FOREIGN KEY ("importJobId") REFERENCES "ImportJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_importJobId_fkey" FOREIGN KEY ("importJobId") REFERENCES "ImportJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportRowError" ADD CONSTRAINT "ImportRowError_importJobId_fkey" FOREIGN KEY ("importJobId") REFERENCES "ImportJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

