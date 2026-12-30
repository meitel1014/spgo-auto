import type { SheetTeam } from '../schemas';
import { PLAYER_SLOTS } from './teamEdits';
import { normalizeName } from './teamMatching';

const TEAM_HEADER = 'チーム名';
const PLAYER_HEADER_PREFIX = 'プレイヤー名';

export type SheetColumns = { team: string; players: string[] };

function detectColumns(headers: string[]): { team: number; players: number[] } {
  const team = headers.indexOf(TEAM_HEADER);
  if (team < 0) throw new Error(`見出しが「${TEAM_HEADER}」の列が見つかりません`);
  const candidates = headers.flatMap((header, index) => (header.startsWith(PLAYER_HEADER_PREFIX) ? [index] : []));
  const players = candidates.slice(0, PLAYER_SLOTS);
  if (players.length < PLAYER_SLOTS) {
    throw new Error(`見出しが「${PLAYER_HEADER_PREFIX}」で始まる列が ${PLAYER_SLOTS} つ必要です(${players.length} つ見つかりました)`);
  }
  const used = [team, ...players];
  const ambiguous = headers.find(
    (header, index) =>
      (candidates.length > PLAYER_SLOTS || !used.includes(index)) &&
      used.some((column) => column !== index && headers[column] === header),
  );
  if (ambiguous) throw new Error(`見出しが「${ambiguous}」の列が 2 つ以上あります。使わない列の見出しを変えてください`);
  return { team, players };
}

export function readSheet(cells: string[][]): { teams: SheetTeam[]; columns: SheetColumns } {
  const [headers = [], ...rows] = cells.map((row) => row.map((cell) => cell.trim()));
  const { team, players } = detectColumns(headers);
  return {
    teams: rows
      .map((row, index) => ({ row: index + 2, name: row[team] ?? '', players: players.map((column) => row[column] ?? '') }))
      .filter(({ name }) => name !== ''),
    columns: { team: headers[team], players: players.map((column) => headers[column]) },
  };
}

export function duplicateRows(
  teams: SheetTeam[],
  valueOf: (team: SheetTeam) => string,
): { value: string; rows: number[] }[] {
  const groups = new Map<string, { value: string; rows: number[] }>();
  for (const team of teams) {
    const value = valueOf(team);
    const key = normalizeName(value);
    if (!key) continue;
    const group = groups.get(key) ?? { value, rows: [] };
    group.rows.push(team.row);
    groups.set(key, group);
  }
  return [...groups.values()].filter(({ rows }) => rows.length > 1);
}
