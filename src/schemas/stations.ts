import { z } from 'zod';

export const cardStateSchema = z.object({
  teamIds: z.tuple([z.string(), z.string()]),
  blockId: z.string().nullable(),
  swapped: z.boolean(),
  wins: z.tuple([z.number().int().min(0), z.number().int().min(0)]),
});

export const stationStateSchema = z.object({
  blockId: z.string().nullable(),
  sequence: z.array(z.string()),
  cursor: z.number().int().min(0),
  current: z.string().nullable(),
  cards: z.record(z.string(), cardStateSchema),
  advanceAt: z.number().nullable(),
  lastDetectionAt: z.number().nullable(),
});

export const stationsSchema = z.record(z.string(), stationStateSchema).default({});

export type CardState = z.infer<typeof cardStateSchema>;
export type StationState = z.infer<typeof stationStateSchema>;
export type Stations = z.infer<typeof stationsSchema>;
