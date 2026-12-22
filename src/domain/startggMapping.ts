import { z } from 'zod';
import type { Block, Card, Team } from '../schemas';
import { buildRoundRobinCards, cardKey } from './roundRobin';

export const rawGroupSchema = z.object({
  id: z.coerce.string(),
  displayIdentifier: z.string(),
  wave: z.object({ identifier: z.string().nullable() }).nullable(),
  seeds: z.object({
    nodes: z.array(
      z.object({
        groupSeedNum: z.number().int().nullable(),
        entrant: z
          .object({
            id: z.coerce.string(),
            name: z.string(),
            participants: z.array(z.object({ gamerTag: z.string().nullable() })).nullable(),
          })
          .nullable(),
      }),
    ),
  }),
  sets: z
    .object({
      nodes: z.array(
        z.object({
          identifier: z.string().nullable(),
          round: z.number().int().nullable(),
          slots: z
            .array(
              z.object({
                slotIndex: z.number().int().nullable(),
                seed: z.object({ groupSeedNum: z.number().int().nullable() }).nullable(),
              }),
            )
            .nullable(),
        }),
      ),
    })
    .nullable(),
});

export type RawGroup = z.infer<typeof rawGroupSchema>;

const EXPECTED_SETS: Record<number, number> = { 3: 3, 4: 6 };

function cardsFromSets(group: RawGroup, teamIdsBySeed: string[]): Card[] | null {
  const sets = group.sets?.nodes ?? [];
  if (sets.length !== EXPECTED_SETS[teamIdsBySeed.length]) return null;
  const cards: Card[] = [];
  for (const set of sets) {
    const slots = [...(set.slots ?? [])].sort((a, b) => (a.slotIndex ?? 0) - (b.slotIndex ?? 0));
    const seeds = slots.map((slot) => slot.seed?.groupSeedNum ?? 0);
    const valid = seeds.length === 2 && seeds.every((seed) => seed >= 1 && seed <= teamIdsBySeed.length);
    if (!set.identifier || !set.round || set.round < 1 || !valid || seeds[0] === seeds[1]) return null;
    cards.push({
      key: cardKey(group.id, set.identifier),
      blockId: group.id,
      identifier: set.identifier,
      round: set.round,
      teamIds: [teamIdsBySeed[seeds[0] - 1], teamIdsBySeed[seeds[1] - 1]],
      streamed: false,
    });
  }
  if (new Set(cards.map((card) => card.identifier)).size !== cards.length) return null;
  cards.sort((a, b) => a.round - b.round || a.identifier.localeCompare(b.identifier));
  const streamedRounds = new Set<number>();
  for (const card of cards) {
    if (!streamedRounds.has(card.round)) {
      card.streamed = true;
      streamedRounds.add(card.round);
    }
  }
  return cards;
}

export function mapGroup(group: RawGroup): { block: Block; teams: Team[]; cardsFromSets: boolean } {
  const seeded = group.seeds.nodes
    .filter((seed) => seed.entrant !== null && seed.groupSeedNum !== null)
    .sort((a, b) => a.groupSeedNum! - b.groupSeedNum!);
  const teams: Team[] = seeded.map((seed) => {
    const players = (seed.entrant!.participants ?? []).map((p) => p.gamerTag ?? '');
    return {
      id: seed.entrant!.id,
      name: seed.entrant!.name,
      players,
      startggName: seed.entrant!.name,
      startggPlayers: players,
      match: 'none',
    };
  });
  const teamIds = teams.map((team) => team.id);
  const fromSets = cardsFromSets(group, teamIds);
  return {
    block: {
      id: group.id,
      name: group.displayIdentifier,
      wave: group.wave?.identifier ?? null,
      teamIds,
      cards: fromSets ?? buildRoundRobinCards(group.id, teamIds),
    },
    teams,
    cardsFromSets: fromSets !== null,
  };
}
