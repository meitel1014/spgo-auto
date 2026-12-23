import type { SheetTeam } from '../schemas';

const TEAM_HEADER = 'チーム名';
const PLAYER_HEADER_PREFIX = 'プレイヤー名';
const PLAYER_COUNT = 4;

export type SheetColumns = { team: string; players: string[] };

export function detectColumns(headers: string[]): SheetColumns {
  const team = headers.find((header) => header.trim() === TEAM_HEADER);
  if (!team) throw new Error(`見出しが「${TEAM_HEADER}」の列が見つかりません`);
  const players = headers.filter((header) => header.trim().startsWith(PLAYER_HEADER_PREFIX)).slice(0, PLAYER_COUNT);
  if (players.length < PLAYER_COUNT) {
    throw new Error(`見出しが「${PLAYER_HEADER_PREFIX}」で始まる列が ${PLAYER_COUNT} つ必要です(${players.length} つ見つかりました)`);
  }
  return { team, players };
}

export type SheetRow = { row: number; values: Record<string, string> };

export function rowsToTeams(rows: SheetRow[], columns: SheetColumns): SheetTeam[] {
  return rows
    .map(({ row, values }) => ({
      row,
      name: (values[columns.team] ?? '').trim(),
      players: columns.players.map((column) => (values[column] ?? '').trim()),
    }))
    .filter((team) => team.name !== '');
}

export function duplicateNames(teams: SheetTeam[]): { name: string; rows: number[] }[] {
  const rowsByName = new Map<string, number[]>();
  for (const team of teams) {
    rowsByName.set(team.name, [...(rowsByName.get(team.name) ?? []), team.row]);
  }
  return [...rowsByName]
    .filter(([, rows]) => rows.length > 1)
    .map(([name, rows]) => ({ name, rows }));
}
