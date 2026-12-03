import { z } from "zod";

export const titleSupportingEvidenceItemSchema = z.object({
  claim: z.string().trim().min(1),
  sourceField: z.string().trim().min(1),
  observedValue: z.string().trim().min(1),
  basis: z.enum(["observed", "inferred"]),
});

export const titleQualificationOutputSchema = z
  .object({
    classification: z.enum(["FIT", "NO_FIT"]),
    matchedDecisionMakerCategory: z.string().trim().min(1).max(200).nullable(),
    reasoningSummary: z.string().trim().min(10).max(1200),
    supportingEvidence: z.array(titleSupportingEvidenceItemSchema),
    uncertaintyNotes: z.string().trim().min(1).max(1000),
  })
  .superRefine((val, ctx) => {
    if (
      val.classification === "FIT" &&
      (!val.matchedDecisionMakerCategory || val.matchedDecisionMakerCategory.trim().length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["matchedDecisionMakerCategory"],
        message:
          "FIT classification requires matchedDecisionMakerCategory referencing the matched ICP persona or decision-maker group.",
      });
    }
  });

export type TitleQualificationOutput = z.infer<typeof titleQualificationOutputSchema>;
export type TitleSupportingEvidenceItem = z.infer<typeof titleSupportingEvidenceItemSchema>;
