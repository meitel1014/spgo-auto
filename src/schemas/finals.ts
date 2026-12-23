import { z } from 'zod';

export const finalSetSchema = z.object({
  key: z.string(),
  identifier: z.string(),
  round: z.number().int(),
  roundText: z.string(),
  wave: z.number().int().nullable(),
  station: z.number().int().nullable(),
  onStream: z.boolean(),
  teamIds: z.tuple([z.string().nullable(), z.string().nullable()]),
  bestOf: z.number().int().nullable(),
});

export const finalsSchema = z
  .object({
    sets: z.array(finalSetSchema),
    fetchedAt: z.number().nullable(),
  })
  .default({ sets: [], fetchedAt: null });

export type FinalSet = z.infer<typeof finalSetSchema>;
export type Finals = z.infer<typeof finalsSchema>;
