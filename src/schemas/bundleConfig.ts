import { z } from 'zod';

export const bundleConfigSchema = z.object({
  streamStationCount: z.number().int().min(1).max(64).default(16),
});

export type BundleConfig = z.infer<typeof bundleConfigSchema>;
