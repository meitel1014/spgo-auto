import type { SheetTeam, Team, TeamMatch, Tournament } from '../schemas';
import { PLAYER_SLOTS } from './teamEdits';

export type MatchResult = { sheetIndex: number | null; method: TeamMatch };

type Candidate = Pick<Team, 'id' | 'startggName' | 'startggPlayers'>;

export function normalizeName(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function stripDecorations(value: string): string {
  return normalizeName(value)
    .replace(/\s*\([^()]*\)\s*$/, '')
    .replace(/-\d+$/, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function levenshtein(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

export function similarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  return longest === 0 ? 0 : 1 - levenshtein(a, b) / longest;
}

function playerOverlap(team: Candidate, sheetTeam: SheetTeam): number {
  const sheetPlayers = new Set(sheetTeam.players.map(normalizeName).filter(Boolean));
  return new Set(team.startggPlayers.map(normalizeName).filter((name) => sheetPlayers.has(name))).size;
}

function isPlausible(nameSimilarity: number, overlap: number): boolean {
  return nameSimilarity >= 0.8 || (nameSimilarity >= 0.5 && overlap >= 1) || overlap >= 3;
}

export function leaderOf(sheetTeam: SheetTeam): string {
  return sheetTeam.players[0] ?? '';
}

export type TeamOverrides = Record<string, string | null>;

export function overrideProblem(
  teams: Candidate[],
  sheetTeams: SheetTeam[],
  overrides: TeamOverrides,
  teamId: string,
  leader: string,
): string | null {
  const isSame = (other: string | null | undefined) => normalizeName(other ?? '') === normalizeName(leader);
  if (!sheetTeams.some((sheetTeam) => isSame(leaderOf(sheetTeam)))) return `リーダーが「${leader}」の行がシートにありません`;
  const holder = teams.find((team) => team.id !== teamId && isSame(overrides[team.id]));
  return holder ? `リーダーが「${leader}」の行は「${holder.startggName}」に指定済みです。先にそちらの指定を変えてください` : null;
}

export function matchTeams(
  teams: Candidate[],
  sheetTeams: SheetTeam[],
  overrides: TeamOverrides,
): Record<string, MatchResult> {
  const results: Record<string, MatchResult> = {};
  const used = new Set<number>();

  const assignBest = (pairs: { teamId: string; sheetIndex: number; score: number }[], method: TeamMatch) => {
    for (const { teamId, sheetIndex } of [...pairs].sort((a, b) => b.score - a.score)) {
      if (results[teamId] || used.has(sheetIndex)) continue;
      results[teamId] = { sheetIndex, method };
      used.add(sheetIndex);
    }
  };

  const matchBy = (keyOf: (team: Candidate) => string, sheetKeys: string[], method: TeamMatch) => {
    const pairs = teams
      .filter((team) => !results[team.id])
      .flatMap((team) => {
        const key = keyOf(team);
        return sheetTeams.flatMap((sheetTeam, sheetIndex) => {
          if (!key || sheetKeys[sheetIndex] !== key || used.has(sheetIndex)) return [];
          const nameSimilarity = similarity(normalizeName(team.startggName), normalizeName(sheetTeam.name));
          return [{ teamId: team.id, sheetIndex, score: playerOverlap(team, sheetTeam) * 2 + nameSimilarity }];
        });
      });
    assignBest(pairs, method);
  };

  for (const team of teams) {
    if (overrides[team.id] === null) results[team.id] = { sheetIndex: null, method: 'manual' };
  }
  const leaders = sheetTeams.map((sheetTeam) => normalizeName(leaderOf(sheetTeam)));
  matchBy((team) => normalizeName(overrides[team.id] ?? ''), leaders, 'manual');
  const matchByName = (normalize: (value: string) => string, method: TeamMatch) =>
    matchBy((team) => normalize(team.startggName), sheetTeams.map((sheetTeam) => normalize(sheetTeam.name)), method);
  matchByName(normalizeName, 'exact');
  matchByName(stripDecorations, 'normalized');

  const similarPairs = teams
    .filter((team) => !results[team.id])
    .flatMap((team) =>
      sheetTeams.flatMap((sheetTeam, sheetIndex) => {
        if (used.has(sheetIndex)) return [];
        const nameSimilarity = similarity(stripDecorations(team.startggName), stripDecorations(sheetTeam.name));
        const overlap = playerOverlap(team, sheetTeam);
        return isPlausible(nameSimilarity, overlap) ? [{ teamId: team.id, sheetIndex, score: nameSimilarity + overlap * 0.5 }] : [];
      }),
    );
  assignBest(similarPairs, 'similar');

  for (const team of teams) {
    results[team.id] ??= { sheetIndex: null, method: 'none' };
  }
  return results;
}

export function applySheet(
  tournament: Tournament,
  sheetTeams: SheetTeam[],
  overrides: TeamOverrides,
): Tournament {
  const results = matchTeams(Object.values(tournament.teams), sheetTeams, overrides);
  const teams: Record<string, Team> = {};
  for (const team of Object.values(tournament.teams)) {
    const { sheetIndex, method } = results[team.id];
    const sheetTeam = sheetIndex === null ? null : sheetTeams[sheetIndex];
    teams[team.id] = {
      ...team,
      name: sheetTeam?.name ?? team.startggName,
      players: sheetTeam?.players ?? team.startggPlayers.slice(0, PLAYER_SLOTS),
      match: method,
    };
  }
  return { ...tournament, teams };
}
