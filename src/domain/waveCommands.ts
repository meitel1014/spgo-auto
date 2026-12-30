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
  z.object({ type: z.literal('renameWave'), wave: z.number().int().min(0), name: z.string() }),
  z.object({ type: z.literal('resetPlan') }),
  z.object({ type: z.literal('addFinalsWave') }),
  z.object({ type: z.literal('removeFinalsWave'), id: z.string() }),
  z.object({ type: z.literal('renameFinalsWave'), id: z.string(), name: z.string() }),
  z.object({ type: z.literal('startFinals'), tab: z.string() }),
  z.object({
    type: z.literal('setFinalsSlot'),
    tab: z.string(),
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

export type WaveSelection = { row: 'blocks'; wave: number } | { row: 'finals'; tab: string };
