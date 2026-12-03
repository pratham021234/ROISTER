-- AlterTable
ALTER TABLE "CompanyQualificationJob" ADD COLUMN     "pauseRequested" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "CompanyQualification_companyIdentityId_idx" ON "CompanyQualification"("companyIdentityId");
