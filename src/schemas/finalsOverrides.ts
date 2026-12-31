import { z } from 'zod';

export const finalsOverridesSchema = z.record(z.string(), z.record(z.string(), z.array(z.string()))).default({});

export type FinalsOverrides = z.infer<typeof finalsOverridesSchema>;
