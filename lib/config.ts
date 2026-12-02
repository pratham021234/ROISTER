export const APP_CONFIG = {
  brandName: "roister.",
  brandTagline: "Outbound Lead Qualification Workspace",
  description:
    "Evaluate companies against your Ideal Customer Profile, qualify decision-makers, clean contact records, and export verified outbound lists.",
  limits: {
    csvChunkSize: 250,
    aiBatchConcurrency: 5,
    maxCsvFileSizeBytes: 25 * 1024 * 1024,
    maxIcpPdfSizeBytes: 10 * 1024 * 1024,
  },
} as const;
