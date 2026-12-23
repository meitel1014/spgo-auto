import type { FinalSet, StationState, Team, Tournament } from '../schemas';
import { finalsLabel } from './finals';
import { currentCard, isDecided, teamIndexOf } from './stationState';

export type SideView = { team: Team; wins: number };

export type StationView = {
  cardKey: string;
  blockName: string | null;
  label: string | null;
  alpha: SideView;
  bravo: SideView;
  decided: boolean;
};

function teamOf(tournament: Tournament, teamId: string): Team {
  return (
    tournament.teams[teamId] ?? { id: teamId, name: '', players: [], startggName: '', startggPlayers: [], match: 'none' }
  );
}

export function resolveStationView(
  station: StationState | undefined,
  tournament: Tournament | undefined,
  winTarget: number,
  finalSets: FinalSet[] = [],
): StationView | null {
  if (!station || !tournament || !station.current) return null;
  const card = currentCard(station);
  if (!card) return null;
  const alpha = teamIndexOf(card, 'alpha');
  const bravo = teamIndexOf(card, 'bravo');
  const block = card.blockId ? tournament.blocks.find((b) => b.id === card.blockId) : undefined;
  const final = finalSets.find((set) => set.key === station.current);
  return {
    cardKey: station.current,
    blockName: block?.name ?? null,
    label: block ? `予選 ${block.name}ブロック` : final ? finalsLabel(final) : null,
    alpha: { team: teamOf(tournament, card.teamIds[alpha]), wins: card.wins[alpha] },
    bravo: { team: teamOf(tournament, card.teamIds[bravo]), wins: card.wins[bravo] },
    decided: isDecided(card, winTarget),
  };
}
