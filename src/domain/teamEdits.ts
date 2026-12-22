import { z } from 'zod';
import type { TeamEdit, TeamEdits, Tournament } from '../schemas';

export const PLAYER_SLOTS = 4;

export const teamFieldEditSchema = z.discriminatedUnion('field', [
  z.object({ field: z.literal('name'), value: z.string().nullable() }),
  z.object({
    field: z.literal('player'),
    index: z.number().int().min(0).max(PLAYER_SLOTS - 1),
    value: z.string().nullable(),
  }),
]);

export const teamEditMessageSchema = z.object({
  station: z.number().int().min(1),
  source: z.enum(['station', 'dashboard']),
  teamId: z.string(),
  edit: teamFieldEditSchema,
});

export type TeamFieldEdit = z.infer<typeof teamFieldEditSchema>;
export type TeamEditMessage = z.infer<typeof teamEditMessageSchema>;

function isEmpty(edit: TeamEdit): boolean {
  return edit.name === null && edit.players.every((player) => player === null);
}

export function setTeamEdit(edits: TeamEdits, teamId: string, change: TeamFieldEdit): TeamEdits {
  const value = change.value?.trim() || null;
  const current = edits[teamId] ?? { name: null, players: [] };
  const players = Array.from({ length: PLAYER_SLOTS }, (_, i) => current.players[i] ?? null);
  const next: TeamEdit =
    change.field === 'name'
      ? { name: value, players }
      : { name: current.name, players: players.map((player, i) => (i === change.index ? value : player)) };
  const rest = Object.fromEntries(Object.entries(edits).filter(([id]) => id !== teamId));
  return isEmpty(next) ? rest : { ...rest, [teamId]: next };
}

export function applyTeamEdits(tournament: Tournament, edits: TeamEdits): Tournament {
  const teams = Object.fromEntries(
    Object.entries(tournament.teams).map(([id, team]) => {
      const edit = edits[id];
      if (!edit) return [id, team];
      const lastEdited = edit.players.reduce((last, player, i) => (player !== null ? i : last), -1);
      const length = Math.max(team.players.length, lastEdited + 1);
      const players = Array.from({ length }, (_, i) => edit.players[i] ?? team.players[i] ?? '');
      return [id, { ...team, name: edit.name ?? team.name, players }];
    }),
  );
  return { ...tournament, teams };
}
