import { z } from "zod";
import { paginationSchema } from "@/lib/validation";

export const startPostFitValidationSchema = z.object({
  batchSize: z.coerce.number().int().min(1).max(500).optional(),
});

export const processPostFitValidationSchema = z.object({
  jobId: z.string().trim().min(1).optional(),
  batchSize: z.coerce.number().int().min(1).max(500).optional(),
});

export const postFitValidationActionSchema = z.object({
  jobId: z.string().trim().min(1).optional(),
});

export const postFitValidationResultsQuerySchema = paginationSchema.extend({
  jobId: z.string().trim().min(1).optional(),
  filter: z
    .enum(["ALL", "PASSED", "PERSONAL_EMAIL", "DOMAIN_MISMATCH", "UNVERIFIABLE", "FAILED"])
    .default("ALL"),
  search: z.string().trim().max(120).optional(),
});
