export const PROCESSING_DEFAULTS = {
  csvChunkSizeRows: 250,
  aiBatchConcurrency: 5,
  maxCsvUploadMb: 25,
  maxIcpPdfMb: 10,
  enforced: false,
} as const;

export const APP_CONFIG = {
  brandName: "roister.",
  brandTagline: "Outbound Lead Qualification Workspace",
  description:
    "Evaluate companies against your Ideal Customer Profile, qualify decision-makers, clean contact records, and export verified outbound lists.",
  processingDefaults: PROCESSING_DEFAULTS,
} as const;
