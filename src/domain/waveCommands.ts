import { z } from 'zod';

export const waveCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('setAssignment'),
    wave: z.number().int().min(0),
    table: z.number().int().min(1),
    blockId: z.string().nullable(),
  }),
  z.object({ type: z.literal('addWave') }),
  z.object({ type: z.literal('removeWave'), wave: z.number().int().min(0) }),
  z.object({ type: z.literal('resetPlan') }),
  z.object({
    type: z.literal('reflect'),
    wave: z.number().int().min(0),
    tables: z.array(z.number().int().min(1)).min(1),
  }),
]);

export type WaveCommand = z.infer<typeof waveCommandSchema>;
