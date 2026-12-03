import { z } from "zod";
import { paginationSchema } from "@/lib/validation";

export const startTitleQualificationSchema = z.object({
  batchSize: z.coerce.number().int().min(1).max(100).optional(),
});

export const processTitleQualificationSchema = z.object({
  jobId: z.string().trim().min(1).optional(),
  batchSize: z.coerce.number().int().min(1).max(100).optional(),
});

export const titleQualificationActionSchema = z.object({
  jobId: z.string().trim().min(1).optional(),
});

export const titleQualificationResultsQuerySchema = paginationSchema.extend({
  jobId: z.string().trim().min(1).optional(),
  filter: z.enum(["ALL", "FIT", "NO_FIT", "FAILED"]).default("ALL"),
  search: z.string().trim().max(120).optional(),
});
