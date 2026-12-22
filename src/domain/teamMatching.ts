import type { SheetTeam, Team, TeamMatch, Tournament } from '../schemas';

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

export function matchTeams(
  teams: Candidate[],
  sheetTeams: SheetTeam[],
  overrides: Record<string, string | null>,
): Record<string, MatchResult> {
  const results: Record<string, MatchResult> = {};
  const used = new Set<number>();
  const assign = (teamId: string, sheetIndex: number | null, method: TeamMatch) => {
    results[teamId] = { sheetIndex, method };
    if (sheetIndex !== null) used.add(sheetIndex);
  };

  for (const team of teams) {
    if (!(team.id in overrides)) continue;
    const override = overrides[team.id];
    if (override === null) {
      assign(team.id, null, 'manual');
      continue;
    }
    const index = sheetTeams.findIndex((sheetTeam, i) => !used.has(i) && sheetTeam.name === override);
    if (index >= 0) assign(team.id, index, 'manual');
  }

  const matchBy = (key: (value: string) => string, method: TeamMatch) => {
    for (const team of teams) {
      if (results[team.id]) continue;
      const target = key(team.startggName);
      if (!target) continue;
      const index = sheetTeams.findIndex((sheetTeam, i) => !used.has(i) && key(sheetTeam.name) === target);
      if (index >= 0) assign(team.id, index, method);
    }
  };
  matchBy(normalizeName, 'exact');
  matchBy(stripDecorations, 'normalized');

  const candidates = teams
    .filter((team) => !results[team.id])
    .flatMap((team) =>
      sheetTeams
        .map((sheetTeam, sheetIndex) => ({ sheetTeam, sheetIndex }))
        .filter(({ sheetIndex }) => !used.has(sheetIndex))
        .map(({ sheetTeam, sheetIndex }) => {
          const nameSimilarity = similarity(stripDecorations(team.startggName), stripDecorations(sheetTeam.name));
          const overlap = playerOverlap(team, sheetTeam);
          return { teamId: team.id, sheetIndex, nameSimilarity, overlap, score: nameSimilarity + overlap * 0.5 };
        })
        .filter((candidate) => isPlausible(candidate.nameSimilarity, candidate.overlap)),
    )
    .sort((a, b) => b.score - a.score);
  for (const candidate of candidates) {
    if (results[candidate.teamId] || used.has(candidate.sheetIndex)) continue;
    assign(candidate.teamId, candidate.sheetIndex, 'similar');
  }

  for (const team of teams) {
    results[team.id] ??= { sheetIndex: null, method: 'none' };
  }
  return results;
}

export function applySheet(
  tournament: Tournament,
  sheetTeams: SheetTeam[],
  overrides: Record<string, string | null>,
): Tournament {
  const results = matchTeams(Object.values(tournament.teams), sheetTeams, overrides);
  const teams: Record<string, Team> = {};
  for (const team of Object.values(tournament.teams)) {
    const { sheetIndex, method } = results[team.id];
    const sheetTeam = sheetIndex === null ? null : sheetTeams[sheetIndex];
    teams[team.id] = {
      ...team,
      name: sheetTeam?.name ?? team.startggName,
      players: sheetTeam?.players ?? team.startggPlayers,
      match: method,
    };
  }
  return { ...tournament, teams };
}
