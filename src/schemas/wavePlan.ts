import { z } from 'zod';

export const waveSchema = z.object({
  label: z.string(),
  assignments: z.record(z.string().nullable()),
});

export const wavePlanSchema = z
  .object({
    waves: z.array(waveSchema),
    reflected: z.record(z.number().int().nullable()),
  })
  .default({ waves: [], reflected: {} });

export type Wave = z.infer<typeof waveSchema>;
export type WavePlan = z.infer<typeof wavePlanSchema>;
