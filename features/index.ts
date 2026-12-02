/**
 * Feature module registry & architectural boundaries:
 * - features/campaigns: Campaign creation, lifecycle state, and summary views
 * - features/leads: Lead ingestion tables, filters, and export actions
 * - features/qualification: Company-fit and title-fit evaluation workflows
 * - features/prompts: AI-generated editable ICP qualification prompt editors
 * - features/processing: Batch orchestration, progress tracking, and checkpoint recovery
 * - features/analytics: Campaign-level qualification funnel and validation reporting
 */
export const FEATURE_MODULES = [
  "campaigns",
  "leads",
  "qualification",
  "prompts",
  "processing",
  "analytics",
] as const;

export type FeatureModuleName = (typeof FEATURE_MODULES)[number];
