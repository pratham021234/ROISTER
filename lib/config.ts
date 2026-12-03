export const PROCESSING_DEFAULTS = {
  csvChunkSizeRows: 250,
  aiBatchConcurrency: 5,
  maxCsvUploadMb: 25,
  maxIcpPdfMb: 10,
  enforced: false,
} as const;

export const AI_DEFAULTS = {
  timeoutMs: 45_000,
  maxRetries: 2,
  retryBaseDelayMs: 600,
  maxIcpTextCharacters: 120_000,
  maxPromptContentLength: 24_000,
} as const;

export const COMPANY_QUALIFICATION_CONFIG = {
  batchSize: 10,
  concurrency: 3,
  lockLeaseMs: 2 * 60 * 1000,
  scoreBands: {
    STRONG_FIT: { min: 75, max: 100, label: "Strong Fit" },
    POTENTIAL_FIT: { min: 45, max: 74, label: "Potential Fit" },
    POOR_FIT: { min: 0, max: 44, label: "Poor Fit" },
    INSUFFICIENT_INFORMATION: { min: null, max: null, label: "Insufficient Information" },
  },
} as const;

export const TITLE_QUALIFICATION_CONFIG = {
  batchSize: 25,
  concurrency: 4,
  lockLeaseMs: 2 * 60 * 1000,
} as const;

export const POST_FIT_VALIDATION_CONFIG = {
  batchSize: 100,
  concurrency: 10,
  lockLeaseMs: 2 * 60 * 1000,
} as const;

export const FINAL_QUALIFICATION_CONFIG = {
  batchSize: 100,
  concurrency: 10,
  exportChunkSize: 200,
  lockLeaseMs: 2 * 60 * 1000,
} as const;

export const APP_CONFIG = {
  brandName: "roister.",
  brandTagline: "Outbound Lead Qualification Workspace",
  description:
    "Evaluate companies against your Ideal Customer Profile, qualify decision-makers, clean contact records, and export verified outbound lists.",
  processingDefaults: PROCESSING_DEFAULTS,
  aiDefaults: AI_DEFAULTS,
  companyQualification: COMPANY_QUALIFICATION_CONFIG,
  titleQualification: TITLE_QUALIFICATION_CONFIG,
  postFitValidation: POST_FIT_VALIDATION_CONFIG,
  finalQualification: FINAL_QUALIFICATION_CONFIG,
} as const;
