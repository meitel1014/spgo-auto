import { DEFAULT_SETTINGS } from '../schemas';
import type { Block, FinalSet, Settings, Team, Tournament } from '../schemas';
import { parseStationNumber } from './finals';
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

export const FINALS_PHASE = { id: '9', name: '決勝', order: 2 };

export function makeFinalSet(
  identifier: string,
  round: number,
  stationNumber: number | null,
  extra: Partial<FinalSet> = {},
): FinalSet {
  const { wave, station } = parseStationNumber(stationNumber);
  return {
    key: `finals:g:${identifier}`,
    phase: FINALS_PHASE,
    identifier,
    round,
    roundText: `Round ${round}`,
    wave,
    station,
    onStream: false,
    teamIds: ['x', 'y'],
    ...extra,
  };
}
