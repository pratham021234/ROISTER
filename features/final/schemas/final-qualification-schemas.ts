import { z } from "zod";
import { paginationSchema } from "@/lib/validation";

export const startFinalQualificationSchema = z.object({
  batchSize: z.coerce.number().int().min(1).max(500).optional(),
});

export const processFinalQualificationSchema = z.object({
  jobId: z.string().trim().min(1).optional(),
  batchSize: z.coerce.number().int().min(1).max(500).optional(),
});

export const finalQualificationActionSchema = z.object({
  jobId: z.string().trim().min(1).optional(),
});

export const finalQualificationResultsQuerySchema = paginationSchema.extend({
  jobId: z.string().trim().min(1).optional(),
  filter: z.enum(["ALL", "STRONG_FIT", "POTENTIAL_FIT", "FAILED"]).default("ALL"),
  search: z.string().trim().max(120).optional(),
});
