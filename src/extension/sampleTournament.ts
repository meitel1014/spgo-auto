import { buildRoundRobinCards } from '../domain/roundRobin';
import type { Block, Team, Tournament } from '../schemas';

const BLOCK_SIZES = [4, 4, 3, 4, 4, 3, 4, 4];

export function buildSampleTournament(): Tournament {
  const teams: Record<string, Team> = {};
  const blocks: Block[] = BLOCK_SIZES.map((size, blockIndex) => {
    const name = String(blockIndex + 1);
    const id = `sample-${name}`;
    const teamIds = Array.from({ length: size }, (_, seedIndex) => {
      const teamId = `${id}-${seedIndex + 1}`;
      const label = `${name}-${seedIndex + 1}`;
      const teamName = blockIndex === 1 && seedIndex === 0 ? `とても長い名前のサンプルチーム${label}` : `サンプル${label}`;
      const players = [1, 2, 3, 4].map((n) => `選手${label}-${n}`);
      teams[teamId] = { id: teamId, name: teamName, players, startggName: teamName, startggPlayers: players, match: 'none' };
      return teamId;
    });
    return { id, name, wave: null, teamIds, cards: buildRoundRobinCards(id, teamIds) };
  });
  return { teams, blocks, fetchedAt: null };
}
