import { z } from "zod";
import { paginationSchema } from "@/lib/validation";

export const createCampaignSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Campaign name must be at least 2 characters.")
    .max(120, "Campaign name cannot exceed 120 characters."),
  description: z
    .string()
    .trim()
    .max(1000, "Description cannot exceed 1000 characters.")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

export const uploadFileTypeSchema = z.enum(["LEADS_CSV", "ICP_PDF"]);

export const startImportSchema = z.object({
  fileId: z.string().trim().min(1).optional(),
  importJobId: z.string().trim().min(1).optional(),
  batchSize: z.coerce.number().int().min(10).max(1000).optional(),
  headerMapping: z
    .record(
      z.enum([
        "firstName",
        "lastName",
        "fullName",
        "jobTitle",
        "companyName",
        "companyDomain",
        "email",
        "companyDescription",
        "industry",
        "employeeCount",
        "location",
      ]),
      z.string().trim().min(1)
    )
    .optional(),
});

export const leadsQuerySchema = paginationSchema.extend({
  status: z
    .enum([
      "ALL",
      "VALID",
      "REJECTED_BLANK_EMAIL",
      "REJECTED_MALFORMED_EMAIL",
      "REJECTED_DUPLICATE_EMAIL",
    ])
    .default("ALL"),
  search: z.string().trim().max(120).optional(),
});
