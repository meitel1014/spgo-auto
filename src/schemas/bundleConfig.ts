import { z } from 'zod';

export const bundleConfigSchema = z.object({
  tableCount: z.number().int().min(1).max(64).default(16),
  startgg: z
    .object({
      tournamentSlug: z.string().min(1),
      eventSlug: z.string().min(1),
    })
    .optional(),
});

export type BundleConfig = z.infer<typeof bundleConfigSchema>;
