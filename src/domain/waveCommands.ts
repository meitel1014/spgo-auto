import { z } from 'zod';

export const waveCommandSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('setAssignment'),
    wave: z.number().int().min(0),
    station: z.number().int().min(1),
    blockId: z.string().nullable(),
  }),
  z.object({ type: z.literal('addWave') }),
  z.object({ type: z.literal('removeWave'), wave: z.number().int().min(0) }),
  z.object({ type: z.literal('resetPlan') }),
  z.object({ type: z.literal('startFinals'), group: z.string() }),
  z.object({
    type: z.literal('setFinalsSlot'),
    group: z.string(),
    station: z.number().int().min(1),
    slot: z.number().int().min(0).max(1),
    setKey: z.string().nullable(),
  }),
  z.object({ type: z.literal('resetFinals'), group: z.string() }),
  z.object({
    type: z.literal('reflect'),
    wave: z.number().int().min(0),
    stations: z.array(z.number().int().min(1)).min(1),
  }),
]);

export type WaveCommand = z.infer<typeof waveCommandSchema>;
