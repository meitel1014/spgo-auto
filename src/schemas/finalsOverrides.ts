import { z } from 'zod';

export const finalsOverridesSchema = z.record(z.record(z.array(z.string()))).default({});

export type FinalsOverrides = z.infer<typeof finalsOverridesSchema>;
