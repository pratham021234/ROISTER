/**
 * Shared domain contracts and pipeline interfaces for roister.
 */

export type CampaignStatus =
  "DRAFT" | "INGESTING" | "READY" | "PROCESSING" | "PAUSED" | "COMPLETED" | "FAILED";

export type CampaignFileType = "LEADS_CSV" | "ICP_PDF";

export type StorageProviderType = "LOCAL" | "VERCEL_BLOB";

export type IcpExtractionStatus = "PENDING" | "EXTRACTED" | "NO_TEXT_OCR_REQUIRED" | "FAILED";

export type ImportJobStatus = "PENDING" | "RUNNING" | "PAUSED" | "COMPLETED" | "FAILED";

export type LeadPreprocessingStatus =
  "VALID" | "REJECTED_BLANK_EMAIL" | "REJECTED_MALFORMED_EMAIL" | "REJECTED_DUPLICATE_EMAIL";

export type IcpAnalysisStatus =
  "NOT_STARTED" | "PROCESSING" | "REVIEW_REQUIRED" | "APPROVED" | "FAILED";

export type EvaluationPromptType = "COMPANY_FIT" | "TITLE_FIT";

export type PromptGenerationSource = "AI_GENERATED" | "USER_EDITED" | "RESTORED";

export type PromptVersionStatus = "DRAFT" | "APPROVED" | "ARCHIVED";

export type PromptTestStatus = "COMPLETED" | "FAILED";

export type CompanyQualificationJobStatus =
  "PENDING" | "RUNNING" | "PAUSED" | "COMPLETED" | "COMPLETED_WITH_ERRORS" | "CANCELLED" | "FAILED";

export type CompanyQualificationItemStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

export type CompanyFitStatus =
  "STRONG_FIT" | "POTENTIAL_FIT" | "POOR_FIT" | "INSUFFICIENT_INFORMATION";

export type CompanyFitConfidence = "HIGH" | "MEDIUM" | "LOW";

export type CriterionResult = "MATCH" | "PARTIAL_MATCH" | "NO_MATCH" | "UNKNOWN";

export type TitleQualificationJobStatus =
  "PENDING" | "RUNNING" | "PAUSED" | "COMPLETED" | "COMPLETED_WITH_ERRORS" | "CANCELLED" | "FAILED";

export type TitleQualificationItemStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

export type TitleFitClassification = "FIT" | "NO_FIT";

export type PostFitValidationJobStatus =
  "PENDING" | "RUNNING" | "PAUSED" | "COMPLETED" | "COMPLETED_WITH_ERRORS" | "CANCELLED" | "FAILED";

export type PostFitValidationItemStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

export type PostFitOverallStatus = "PASSED" | "REJECTED" | "UNVERIFIABLE";

export type PersonalEmailCheckResult =
  "CORPORATE_EMAIL" | "PERSONAL_EMAIL_REJECTED" | "PERSONAL_DOMAIN_EXCEPTION" | "INVALID_EMAIL";

export type DomainMatchCheckResult =
  "EXACT_MATCH" | "SUBDOMAIN_MATCH" | "CROSS_TLD_MATCH" | "MISMATCH" | "UNVERIFIABLE";

export type FinalQualificationJobStatus =
  "PENDING" | "RUNNING" | "PAUSED" | "COMPLETED" | "COMPLETED_WITH_ERRORS" | "CANCELLED" | "FAILED";

export type FinalQualificationItemStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

export type FinalQualificationDecision = "QUALIFIED";

export type ProcessingStage =
  | "csv_import"
  | "icp_extraction"
  | "prompt_generation"
  | "company_fit"
  | "title_fit"
  | "contact_validation"
  | "name_cleaning"
  | "export_ready";

export type FitVerdict = "fit" | "not_fit" | "uncertain" | "pending";

export interface ProcessingCheckpoint {
  campaignId: string;
  stage: ProcessingStage;
  lastProcessedRowIndex: number;
  totalRows: number;
  updatedAt: string;
}

export interface ServiceResult<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export type NormalizedLeadField =
  | "firstName"
  | "lastName"
  | "fullName"
  | "jobTitle"
  | "companyName"
  | "companyDomain"
  | "email"
  | "companyDescription"
  | "industry"
  | "employeeCount"
  | "location";

export type HeaderMapping = Partial<Record<NormalizedLeadField, string>>;
