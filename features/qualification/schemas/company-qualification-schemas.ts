import { z } from "zod";
import { paginationSchema } from "@/lib/validation";

export const startCompanyQualificationSchema = z.object({
  batchSize: z.coerce.number().int().min(1).max(50).optional(),
});

export const processCompanyQualificationSchema = z.object({
  jobId: z.string().trim().min(1).optional(),
  batchSize: z.coerce.number().int().min(1).max(50).optional(),
});

export const companyQualificationActionSchema = z.object({
  jobId: z.string().trim().min(1).optional(),
});

export const companyQualificationResultsQuerySchema = paginationSchema.extend({
  jobId: z.string().trim().min(1).optional(),
  filter: z
    .enum(["ALL", "STRONG_FIT", "POTENTIAL_FIT", "POOR_FIT", "INSUFFICIENT_INFORMATION", "FAILED"])
    .default("ALL"),
  search: z.string().trim().max(120).optional(),
});
