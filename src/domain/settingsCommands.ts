import { z } from 'zod';

export const settingsPatchSchema = z
  .object({
    bestOf: z.union([z.literal(3), z.literal(5)]),
    holdSeconds: z.number().int().min(0).max(3600),
    ignoreSeconds: z.number().int().min(0).max(3600),
    roundOrder: z.enum(['descending', 'ascending']),
    startggUrl: z.string(),
    sheet: z.object({ url: z.string(), sheetTitle: z.string() }),
  })
  .partial();

export const teamOverrideSchema = z.discriminatedUnion('mode', [
  z.object({ teamId: z.string(), mode: z.literal('auto') }),
  z.object({ teamId: z.string(), mode: z.literal('none') }),
  z.object({ teamId: z.string(), mode: z.literal('sheet'), leader: z.string().min(1) }),
]);

export type SettingsPatch = z.infer<typeof settingsPatchSchema>;
export type TeamOverride = z.infer<typeof teamOverrideSchema>;
