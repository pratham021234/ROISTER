import { z } from "zod";
import { COMPANY_QUALIFICATION_CONFIG } from "@/lib/config";

export const criterionEvaluationSchema = z.object({
  criterionName: z.string().trim().min(1),
  criterionType: z.enum([
    "industry",
    "company_size",
    "revenue",
    "geography",
    "business_model",
    "product_relevance",
    "positive_signal",
    "negative_signal",
    "mandatory",
    "disqualifier",
  ]),
  result: z.enum(["MATCH", "PARTIAL_MATCH", "NO_MATCH", "UNKNOWN"]),
  explanation: z.string().trim().min(1),
  evidence: z.string().trim().min(1).nullable(),
  confidence: z.enum(["HIGH", "MEDIUM", "LOW"]),
});

export const supportingEvidenceItemSchema = z.object({
  claim: z.string().trim().min(1),
  sourceField: z.string().trim().min(1),
  observedValue: z.string().trim().min(1),
  basis: z.enum(["observed", "inferred"]),
});

export const companyQualificationOutputSchema = z
  .object({
    companyFitStatus: z.enum([
      "STRONG_FIT",
      "POTENTIAL_FIT",
      "POOR_FIT",
      "INSUFFICIENT_INFORMATION",
    ]),
    companyFitScore: z.number().int().min(0).max(100).nullable(),
    confidence: z.enum(["HIGH", "MEDIUM", "LOW"]),
    verdict: z.string().trim().min(5).max(500),
    reasoningSummary: z.string().trim().min(10).max(2000),
    criterionEvaluations: z.array(criterionEvaluationSchema).min(1),
    positiveSignals: z.array(z.string().trim().min(1)),
    negativeSignals: z.array(z.string().trim().min(1)),
    missingInformation: z.array(z.string().trim().min(1)),
    supportingEvidence: z.array(supportingEvidenceItemSchema),
    disqualificationReasons: z.array(z.string().trim().min(1)),
    uncertaintyNotes: z.string().trim().min(1),
  })
  .superRefine((val, ctx) => {
    if (val.companyFitStatus === "INSUFFICIENT_INFORMATION") {
      if (val.companyFitScore !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["companyFitScore"],
          message:
            "INSUFFICIENT_INFORMATION must have companyFitScore set to null so missing evidence is not represented as a low-fit score.",
        });
      }
      if (val.missingInformation.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["missingInformation"],
          message: "INSUFFICIENT_INFORMATION requires at least one entry in missingInformation.",
        });
      }
      if (val.confidence === "HIGH") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["confidence"],
          message:
            "INSUFFICIENT_INFORMATION cannot be marked HIGH confidence when critical evidence is missing.",
        });
      }
      return;
    }

    const band = COMPANY_QUALIFICATION_CONFIG.scoreBands[val.companyFitStatus];
    if (val.companyFitScore === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["companyFitScore"],
        message: `${val.companyFitStatus} requires an integer score between ${band.min} and ${band.max}.`,
      });
      return;
    }

    if (band.min !== null && band.max !== null) {
      if (val.companyFitScore < band.min || val.companyFitScore > band.max) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["companyFitScore"],
          message: `Score ${val.companyFitScore} is outside the required ${band.min}-${band.max} range for ${val.companyFitStatus}.`,
        });
      }
    }
  });

export type CompanyQualificationOutput = z.infer<typeof companyQualificationOutputSchema>;
export type CriterionEvaluation = z.infer<typeof criterionEvaluationSchema>;
export type SupportingEvidenceItem = z.infer<typeof supportingEvidenceItemSchema>;
