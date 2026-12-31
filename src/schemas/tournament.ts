import { z } from 'zod';

export const teamMatchSchema = z.enum(['exact', 'normalized', 'similar', 'manual', 'none']);

export const teamSchema = z.object({
  id: z.string(),
  name: z.string(),
  players: z.array(z.string()),
  startggName: z.string(),
  startggPlayers: z.array(z.string()),
  match: teamMatchSchema,
});

export const cardSchema = z.object({
  key: z.string(),
  blockId: z.string(),
  identifier: z.string(),
  round: z.number().int(),
  teamIds: z.tuple([z.string(), z.string()]),
  streamed: z.boolean(),
});

export const blockSchema = z.object({
  id: z.string(),
  name: z.string(),
  wave: z.string().nullable(),
  teamIds: z.array(z.string()),
  cards: z.array(cardSchema),
});

export const tournamentSchema = z
  .object({
    teams: z.record(z.string(), teamSchema),
    blocks: z.array(blockSchema),
    fetchedAt: z.number().nullable(),
  })
  .default({ teams: {}, blocks: [], fetchedAt: null });

export type TeamMatch = z.infer<typeof teamMatchSchema>;
export type Team = z.infer<typeof teamSchema>;
export type Card = z.infer<typeof cardSchema>;
export type Block = z.infer<typeof blockSchema>;
export type Tournament = z.infer<typeof tournamentSchema>;
