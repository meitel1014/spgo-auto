import { DEFAULT_SETTINGS } from '../schemas';
import type { Block, Settings, Team, Tournament } from '../schemas';
import { buildRoundRobinCards } from './roundRobin';

export function makeBlock(id: string, size: 3 | 4): Block {
  const teamIds = Array.from({ length: size }, (_, i) => `${id}-${i + 1}`);
  return { id, name: id, wave: null, teamIds, cards: buildRoundRobinCards(id, teamIds) };
}

export function makeTournament(blocks: Block[]): Tournament {
  const teams: Record<string, Team> = {};
  for (const block of blocks) {
    for (const teamId of block.teamIds) {
      const name = `チーム${teamId}`;
      const players = [1, 2, 3, 4].map((n) => `${teamId}の選手${n}`);
      teams[teamId] = { id: teamId, name, players, startggName: name, startggPlayers: players, match: 'none' };
    }
  }
  return { teams, blocks, fetchedAt: null };
}

export function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, sheet: { ...DEFAULT_SETTINGS.sheet }, ...overrides };
}
