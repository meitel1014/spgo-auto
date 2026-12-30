import { z } from 'zod';

export const sideSchema = z.enum(['alpha', 'bravo']);

export const stationCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('selectBlock'), blockId: z.string() }),
  z.object({ type: z.literal('selectCard'), cardKey: z.string() }),
  z.object({ type: z.literal('selectCustom'), teamIds: z.tuple([z.string(), z.string()]) }),
  z.object({ type: z.literal('adjustWin'), side: sideSchema, delta: z.union([z.literal(1), z.literal(-1)]) }),
  z.object({ type: z.literal('swap') }),
  z.object({ type: z.literal('step'), direction: z.enum(['prev', 'next']) }),
]);

export const stationCommandMessageSchema = z.object({
  station: z.number().int().min(1),
  source: z.enum(['station', 'dashboard']),
  command: stationCommandSchema,
  seen: z.string(),
});

export type Side = z.infer<typeof sideSchema>;
export type StationCommand = z.infer<typeof stationCommandSchema>;
export type StationCommandMessage = z.infer<typeof stationCommandMessageSchema>;
