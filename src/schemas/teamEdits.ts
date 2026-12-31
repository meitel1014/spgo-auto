import { z } from 'zod';

export const teamEditSchema = z.object({
  name: z.string().nullable(),
  players: z.array(z.string().nullable()),
});

export const teamEditsSchema = z.record(z.string(), teamEditSchema).default({});

export type TeamEdit = z.infer<typeof teamEditSchema>;
export type TeamEdits = z.infer<typeof teamEditsSchema>;
