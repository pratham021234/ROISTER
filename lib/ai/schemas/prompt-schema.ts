import { z } from "zod";
import { AI_DEFAULTS } from "@/lib/config";

export const companyPromptConfigurationSchema = z.object({
  productValueProposition: z.string().trim().min(1),
  targetIndustries: z.array(z.string().trim().min(1)),
  keyCharacteristics: z.array(z.string().trim().min(1)),
  strongFitDefinition: z.string().trim().min(1),
  weakFitDefinition: z.string().trim().min(1),
  disqualifyingRules: z.array(z.string().trim().min(1)),
  informationSources: z.array(z.string().trim().min(1)),
  missingEvidencePolicy: z.string().trim().min(1),
  uncertaintyHandling: z.string().trim().min(1),
});

export const generatedCompanyPromptSchema = z.object({
  promptName: z.string().trim().min(2).max(140),
  promptContent: z.string().trim().min(50).max(AI_DEFAULTS.maxPromptContentLength),
  configuration: companyPromptConfigurationSchema,
});

export const titlePromptConfigurationSchema = z.object({
  targetTitles: z.array(z.string().trim().min(1)),
  relevantDepartments: z.array(z.string().trim().min(1)),
  seniorityRequirements: z.string().trim().min(1),
  decisionResponsibilities: z.array(z.string().trim().min(1)),
  buyingInfluenceGuidance: z.string().trim().min(1),
  excludedTitles: z.array(z.string().trim().min(1)),
  adjacentTitles: z.array(z.string().trim().min(1)),
  ambiguousTitlePolicy: z.string().trim().min(1),
  insufficientInfoPolicy: z.string().trim().min(1),
});

export const generatedTitlePromptSchema = z.object({
  promptName: z.string().trim().min(2).max(140),
  promptContent: z.string().trim().min(50).max(AI_DEFAULTS.maxPromptContentLength),
  configuration: titlePromptConfigurationSchema,
});

export type GeneratedCompanyPrompt = z.infer<typeof generatedCompanyPromptSchema>;
export type GeneratedTitlePrompt = z.infer<typeof generatedTitlePromptSchema>;

export const savePromptVersionInputSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  content: z.string().trim().min(20).max(AI_DEFAULTS.maxPromptContentLength).optional(),
  restoreFromVersionId: z.string().trim().min(1).optional(),
});

export const approvePromptInputSchema = z.object({
  versionId: z.string().trim().min(1),
});

export const companyTestInputSchema = z.object({
  companyName: z.string().trim().min(1, "Company name is required.").max(200),
  website: z.string().trim().max(300).optional(),
  description: z.string().trim().max(3000).optional(),
  industry: z.string().trim().max(200).optional(),
  employeeCount: z.string().trim().max(100).optional(),
  geography: z.string().trim().max(200).optional(),
});

export const titleTestInputSchema = z.object({
  personName: z.string().trim().max(200).optional(),
  jobTitle: z.string().trim().min(1, "Job title is required.").max(200),
  department: z.string().trim().max(200).optional(),
  company: z.string().trim().max(200).optional(),
  professionalContext: z.string().trim().max(3000).optional(),
});

export const promptTestRequestSchema = z.object({
  evaluationPromptVersionId: z.string().trim().min(1),
  input: z.union([companyTestInputSchema, titleTestInputSchema]),
});

export const promptTestOutputSchema = z.object({
  verdict: z.enum(["strong_fit", "moderate_fit", "weak_fit", "not_fit", "uncertain"]),
  confidence: z.enum(["high", "medium", "low"]),
  reasoningSummary: z.string().trim().min(1),
  supportingEvidence: z.array(z.string().trim().min(1)),
  missingInformation: z.array(z.string().trim().min(1)),
  uncertaintyNotes: z.string().trim().min(1),
  suggestedPromptImprovements: z.array(z.string().trim().min(1)),
});

export type PromptTestOutput = z.infer<typeof promptTestOutputSchema>;
export type CompanyTestInput = z.infer<typeof companyTestInputSchema>;
export type TitleTestInput = z.infer<typeof titleTestInputSchema>;
