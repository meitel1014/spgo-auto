import { z } from 'zod';

export const sheetTeamSchema = z.object({
  row: z.number().int(),
  name: z.string(),
  players: z.array(z.string()),
});

export const EMPTY_SHEET_DATA = {
  teams: [],
  loadedAt: null,
  columns: null,
  error: null,
  overrides: {},
};

export const sheetDataSchema = z
  .object({
    teams: z.array(sheetTeamSchema),
    loadedAt: z.number().nullable(),
    columns: z.object({ team: z.string(), players: z.array(z.string()) }).nullable(),
    error: z.string().nullable(),
    overrides: z.record(z.string(), z.string().nullable()),
  })
  .default(EMPTY_SHEET_DATA);

export type SheetTeam = z.infer<typeof sheetTeamSchema>;
export type SheetData = z.infer<typeof sheetDataSchema>;
