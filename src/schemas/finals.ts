import { z } from 'zod';

export const finalsPhaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  order: z.number(),
});

export const finalSetSchema = z.object({
  key: z.string(),
  phase: finalsPhaseSchema,
  identifier: z.string(),
  round: z.number().int(),
  roundText: z.string(),
  wave: z.number().int().nullable(),
  station: z.number().int().nullable(),
  onStream: z.boolean(),
  teamIds: z.tuple([z.string().nullable(), z.string().nullable()]),
});

export const finalsSchema = z
  .object({
    sets: z.array(finalSetSchema),
    fetchedAt: z.number().nullable(),
  })
  .default({ sets: [], fetchedAt: null });

export type FinalsPhase = z.infer<typeof finalsPhaseSchema>;
export type FinalSet = z.infer<typeof finalSetSchema>;
export type Finals = z.infer<typeof finalsSchema>;
