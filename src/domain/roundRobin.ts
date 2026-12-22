import type { Block, Card, RoundOrder } from '../schemas';

type Pairing = { identifier: string; round: number; seeds: [number, number]; streamed: boolean };

const FOUR_TEAMS: Pairing[] = [
  { identifier: 'A', round: 1, seeds: [1, 4], streamed: true },
  { identifier: 'B', round: 1, seeds: [2, 3], streamed: false },
  { identifier: 'C', round: 2, seeds: [1, 3], streamed: true },
  { identifier: 'D', round: 2, seeds: [4, 2], streamed: false },
  { identifier: 'E', round: 3, seeds: [1, 2], streamed: true },
  { identifier: 'F', round: 3, seeds: [3, 4], streamed: false },
];

const THREE_TEAMS: Pairing[] = [
  { identifier: 'A', round: 1, seeds: [2, 3], streamed: true },
  { identifier: 'B', round: 2, seeds: [1, 3], streamed: true },
  { identifier: 'C', round: 3, seeds: [1, 2], streamed: true },
];

export function cardKey(blockId: string, identifier: string): string {
  return `${blockId}:${identifier}`;
}

export function customCardKey(teamIds: [string, string]): string {
  return `custom:${teamIds[0]}:${teamIds[1]}`;
}

export function buildRoundRobinCards(blockId: string, teamIdsBySeed: string[]): Card[] {
  const pairings =
    teamIdsBySeed.length === 4 ? FOUR_TEAMS : teamIdsBySeed.length === 3 ? THREE_TEAMS : [];
  return pairings.map(({ identifier, round, seeds, streamed }) => ({
    key: cardKey(blockId, identifier),
    blockId,
    identifier,
    round,
    teamIds: [teamIdsBySeed[seeds[0] - 1], teamIdsBySeed[seeds[1] - 1]],
    streamed,
  }));
}

export function buildSequence(block: Block, roundOrder: RoundOrder): string[] {
  const direction = roundOrder === 'descending' ? -1 : 1;
  return block.cards
    .filter((card) => card.streamed)
    .sort((a, b) => direction * (a.round - b.round) || a.identifier.localeCompare(b.identifier))
    .map((card) => card.key);
}
