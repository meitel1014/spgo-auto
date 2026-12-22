import { z } from 'zod';

export const DEFAULT_SETTINGS = {
  bestOf: 3,
  holdSeconds: 60,
  ignoreSeconds: 120,
  roundOrder: 'descending',
  startggUrl: '',
  sheet: { url: '', sheetTitle: '' },
} as const;

export const settingsSchema = z
  .object({
    bestOf: z.union([z.literal(3), z.literal(5)]),
    holdSeconds: z.number().int().min(0),
    ignoreSeconds: z.number().int().min(0),
    roundOrder: z.enum(['descending', 'ascending']),
    startggUrl: z.string(),
    sheet: z.object({
      url: z.string(),
      sheetTitle: z.string(),
    }),
  })
  .default(DEFAULT_SETTINGS);

export type Settings = z.infer<typeof settingsSchema>;
export type RoundOrder = Settings['roundOrder'];
