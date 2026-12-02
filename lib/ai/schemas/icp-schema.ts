import { z } from "zod";

export const icpEvidenceSchema = z.object({
  criterion: z.string().trim().min(1),
  supportingQuote: z.string().trim().min(1).nullable(),
  sourcePage: z.number().int().positive().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
  basis: z.enum(["explicit", "inferred"]),
});

export const icpCompanyProfileSchema = z.object({
  summary: z.string().trim(),
  targetIndustries: z.array(z.string().trim().min(1)),
  preferredCompanyTypes: z.array(z.string().trim().min(1)),
  companySize: z.string().trim().nullable(),
  employeeCountRange: z.object({
    min: z.number().int().nonnegative().nullable(),
    max: z.number().int().positive().nullable(),
    label: z.string().trim().nullable(),
  }),
  revenueRange: z.object({
    min: z.string().trim().nullable(),
    max: z.string().trim().nullable(),
    label: z.string().trim().nullable(),
  }),
  geography: z.array(z.string().trim().min(1)),
  businessModels: z.array(z.string().trim().min(1)),
  preferredMaturity: z.array(z.string().trim().min(1)),
  technologiesOrPlatforms: z.array(z.string().trim().min(1)),
});

export const icpPositiveSignalsSchema = z.object({
  strongCharacteristics: z.array(z.string().trim().min(1)),
  businessChallenges: z.array(z.string().trim().min(1)),
  technologyIndicators: z.array(z.string().trim().min(1)),
  growthIndicators: z.array(z.string().trim().min(1)),
  operationalRequirements: z.array(z.string().trim().min(1)),
  otherExplicitCriteria: z.array(z.string().trim().min(1)),
});

export const icpNegativeSignalsSchema = z.object({
  excludedIndustries: z.array(z.string().trim().min(1)),
  excludedCompanyTypes: z.array(z.string().trim().min(1)),
  sizeRestrictions: z.array(z.string().trim().min(1)),
  geographicExclusions: z.array(z.string().trim().min(1)),
  otherDisqualifiers: z.array(z.string().trim().min(1)),
});

export const icpBuyerPersonaSchema = z.object({
  personaName: z.string().trim().min(1),
  jobTitles: z.array(z.string().trim().min(1)),
  seniority: z.string().trim().nullable(),
  department: z.string().trim().nullable(),
  decisionMakingAuthority: z.enum([
    "decision_maker",
    "champion",
    "influencer",
    "blocker",
    "unspecified",
  ]),
  buyingInfluence: z.string().trim().nullable(),
  responsibilities: z.array(z.string().trim().min(1)),
  productRelevance: z.string().trim().min(1),
});

export const icpQualificationPrioritiesSchema = z.object({
  mandatoryCriteria: z.array(z.string().trim().min(1)),
  strongPreferenceCriteria: z.array(z.string().trim().min(1)),
  optionalCriteria: z.array(z.string().trim().min(1)),
  disqualifyingCriteria: z.array(z.string().trim().min(1)),
});

export const icpAmbiguitiesSchema = z.object({
  missingCompanySize: z.boolean(),
  unspecifiedGeography: z.boolean(),
  ambiguousIndustries: z.boolean(),
  missingBuyerPersonas: z.boolean(),
  conflictingInstructions: z.array(z.string().trim().min(1)),
  unclearRequirements: z.array(z.string().trim().min(1)),
  summaryNotes: z.array(z.string().trim().min(1)),
});

export const icpProfileSchema = z.object({
  companyProfile: icpCompanyProfileSchema,
  companySignals: z.object({
    positiveSignals: icpPositiveSignalsSchema,
    negativeSignals: icpNegativeSignalsSchema,
  }),
  buyerPersonas: z.array(icpBuyerPersonaSchema),
  qualificationPriorities: icpQualificationPrioritiesSchema,
  ambiguities: icpAmbiguitiesSchema,
  evidence: z.array(icpEvidenceSchema),
});

export type IcpProfile = z.infer<typeof icpProfileSchema>;
export type IcpBuyerPersona = z.infer<typeof icpBuyerPersonaSchema>;
export type IcpEvidence = z.infer<typeof icpEvidenceSchema>;

/**
 * Validates whether an edited or extracted ICP profile contains sufficient
 * foundational company and persona criteria to be formally approved.
 */
export function validateIcpApprovalReadiness(profile: IcpProfile): {
  valid: boolean;
  missingRequirements: string[];
} {
  const missingRequirements: string[] = [];

  if (!profile.companyProfile.summary || profile.companyProfile.summary.trim().length < 10) {
    missingRequirements.push("Company profile summary must be at least 10 characters.");
  }

  const hasCompanySignal =
    profile.companyProfile.targetIndustries.length > 0 ||
    profile.companyProfile.preferredCompanyTypes.length > 0 ||
    profile.companySignals.positiveSignals.strongCharacteristics.length > 0 ||
    profile.qualificationPriorities.mandatoryCriteria.length > 0;

  if (!hasCompanySignal) {
    missingRequirements.push(
      "At least one target industry, company type, positive signal, or mandatory criterion is required."
    );
  }

  const hasPersonaOrTitle =
    profile.buyerPersonas.length > 0 &&
    profile.buyerPersonas.some((p) => p.personaName.trim().length > 0 && p.jobTitles.length > 0);

  if (!hasPersonaOrTitle) {
    missingRequirements.push(
      "At least one buyer persona with one or more target job titles is required."
    );
  }

  return {
    valid: missingRequirements.length === 0,
    missingRequirements,
  };
}
