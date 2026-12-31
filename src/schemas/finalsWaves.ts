import { z } from 'zod';

export const finalsWaveSchema = z.object({
  id: z.string(),
  label: z.string(),
  name: z.string().optional(),
  assignments: z.record(z.string(), z.array(z.string())),
});

export const finalsWavesSchema = z.object({ waves: z.array(finalsWaveSchema) }).default({ waves: [] });

export type FinalsWave = z.infer<typeof finalsWaveSchema>;
export type FinalsWaves = z.infer<typeof finalsWavesSchema>;
