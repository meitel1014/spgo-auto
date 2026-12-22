import type { TableState, Team, Tournament } from '../schemas';
import { currentCard, isDecided, teamIndexOf } from './tableState';

export type SideView = { team: Team; wins: number };

export type TableView = {
  cardKey: string;
  blockName: string | null;
  alpha: SideView;
  bravo: SideView;
  decided: boolean;
};

function teamOf(tournament: Tournament, teamId: string): Team {
  return (
    tournament.teams[teamId] ?? { id: teamId, name: '', players: [], startggName: '', startggPlayers: [], match: 'none' }
  );
}

export function resolveTableView(
  table: TableState | undefined,
  tournament: Tournament | undefined,
  winTarget: number,
): TableView | null {
  if (!table || !tournament || !table.current) return null;
  const card = currentCard(table);
  if (!card) return null;
  const alpha = teamIndexOf(card, 'alpha');
  const bravo = teamIndexOf(card, 'bravo');
  const block = card.blockId ? tournament.blocks.find((b) => b.id === card.blockId) : undefined;
  return {
    cardKey: table.current,
    blockName: block?.name ?? null,
    alpha: { team: teamOf(tournament, card.teamIds[alpha]), wins: card.wins[alpha] },
    bravo: { team: teamOf(tournament, card.teamIds[bravo]), wins: card.wins[bravo] },
    decided: isDecided(card, winTarget),
  };
}
