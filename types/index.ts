/**
 * Shared domain contracts and pipeline interfaces for roister.
 * Business logic and persistence implementations are added in subsequent modules.
 */

export type CampaignStatus =
  "draft" | "ingesting" | "ready" | "processing" | "paused" | "completed" | "failed";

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
