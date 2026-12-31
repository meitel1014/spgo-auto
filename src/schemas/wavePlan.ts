import { z } from 'zod';

export const waveSchema = z.object({
  label: z.string(),
  name: z.string().optional(),
  assignments: z.record(z.string(), z.string().nullable()),
});

export const wavePlanSchema = z.object({ waves: z.array(waveSchema) }).default({ waves: [] });

export type Wave = z.infer<typeof waveSchema>;
export type WavePlan = z.infer<typeof wavePlanSchema>;
