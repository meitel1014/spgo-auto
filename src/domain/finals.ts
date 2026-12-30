import { z } from 'zod';
import type { FinalSet, FinalsOverrides, FinalsPhase, FinalsWave, Tournament } from '../schemas';
import { rawEntrantSchema, type RawEntrant } from './startggResponse';

export const FINALS_PREFIX = 'finals:';

export const rawFinalSetSchema = z.object({
  identifier: z.string().nullable(),
  round: z.number().int().nullable(),
  fullRoundText: z.string().nullable(),
  station: z.object({ number: z.number().int().nullable() }).nullable(),
  stream: z.object({ streamName: z.string().nullable() }).nullable(),
  slots: z
    .array(
      z.object({
        slotIndex: z.number().int().nullable(),
        entrant: rawEntrantSchema.nullable(),
      }),
    )
    .nullable(),
});

export type RawFinalSet = z.infer<typeof rawFinalSetSchema>;

export type FinalsGroup = {
  id: string;
  name: string;
  shortName: string;
  phase: FinalsPhase;
  round: number;
  wave: number | null;
  sets: FinalSet[];
};

export function parseStationNumber(value: number | null | undefined): { wave: number | null; station: number | null } {
  if (!value || value < 1) return { wave: null, station: null };
  if (value < 100) return { wave: null, station: value };
  return { wave: Math.floor(value / 100), station: value % 100 || null };
}

export function compareIdentifiers(a: string, b: string): number {
  return a.length - b.length || a.localeCompare(b);
}

export function compareSets(a: FinalSet, b: FinalSet): number {
  return a.phase.order - b.phase.order || a.round - b.round || compareIdentifiers(a.identifier, b.identifier);
}

export function mapFinalSet(
  raw: RawFinalSet,
  groupId: string,
  phase: FinalsPhase,
): { set: FinalSet; entrants: RawEntrant[] } | null {
  if (!raw.identifier || raw.round === null || raw.round < 1) return null;
  const slots = [...(raw.slots ?? [])].sort((a, b) => (a.slotIndex ?? 0) - (b.slotIndex ?? 0));
  const entrants = slots.map((slot) => slot.entrant).filter((entrant): entrant is RawEntrant => entrant !== null);
  const { wave, station } = parseStationNumber(raw.station?.number);
  return {
    set: {
      key: `${FINALS_PREFIX}${groupId}:${raw.identifier}`,
      phase,
      identifier: raw.identifier,
      round: raw.round,
      roundText: raw.fullRoundText ?? `Round ${raw.round}`,
      wave,
      station,
      onStream: raw.stream !== null && raw.stream !== undefined,
      teamIds: [slots[0]?.entrant?.id ?? null, slots[1]?.entrant?.id ?? null],
    },
    entrants,
  };
}

const ROUND_NAMES: [RegExp, string][] = [
  [/^Quarter-Final$/, '準々決勝'],
  [/^Semi-Final$/, '準決勝'],
  [/^(Grand )?Final$/, '決勝'],
  [/^.*\b(3rd|third) place\b.*$/i, '3位決定戦'],
  [/^Round (\d+)$/, '$1回戦'],
];

export const FINALS_LABEL = '決勝トーナメント';

export function roundName({ roundText }: Pick<FinalSet, 'roundText'>): string {
  const known = ROUND_NAMES.find(([pattern]) => pattern.test(roundText));
  return known ? roundText.replace(...known) : roundText;
}

export function finalsLabel(set: Pick<FinalSet, 'roundText'>): string {
  return `${FINALS_LABEL} ${roundName(set)}`;
}

export function isFinalsKey(cardKey: string | null | undefined): boolean {
  return Boolean(cardKey?.startsWith(FINALS_PREFIX));
}

export function hasSeveralPhases(sets: FinalSet[]): boolean {
  return new Set(sets.map((set) => set.phase.id)).size > 1;
}

export function finalsGroups(sets: FinalSet[]): FinalsGroup[] {
  const groups = new Map<string, FinalsGroup>();
  const severalPhases = hasSeveralPhases(sets);
  for (const set of [...sets].sort(compareSets)) {
    if (set.station === null) continue;
    const { phase, round, wave } = set;
    const id = `${phase.id}:r${round}w${wave ?? 0}`;
    const roundAndWave = `${roundName(set)}${wave ? ` WAVE ${wave}` : ''}`;
    const name = `${severalPhases ? phase.name : FINALS_LABEL} ${roundAndWave}`;
    const shortName = severalPhases ? name : roundAndWave;
    const group = groups.get(id) ?? { id, name, shortName, phase, round, wave, sets: [] };
    group.sets.push(set);
    groups.set(id, group);
  }
  return [...groups.values()].sort(
    (a, b) => a.phase.order - b.phase.order || a.round - b.round || (a.wave ?? 0) - (b.wave ?? 0),
  );
}

export function setsAtStation(group: FinalsGroup, station: number): FinalSet[] {
  return group.sets.filter((set) => set.station === station);
}

export const SLOTS_PER_STATION = 2;

export function roundSets(sets: FinalSet[], group: Pick<FinalsGroup, 'phase' | 'round'>): FinalSet[] {
  return sets.filter((set) => set.phase.id === group.phase.id && set.round === group.round).sort(compareSets);
}

export function pickSets(keys: string[], candidates: FinalSet[]): FinalSet[] {
  return keys
    .map((key) => candidates.find((set) => set.key === key))
    .filter((set): set is FinalSet => set !== undefined);
}

export function effectiveSets(
  group: FinalsGroup,
  station: number,
  allSets: FinalSet[],
  overrides: FinalsOverrides,
): FinalSet[] {
  const keys = overrides[group.id]?.[String(station)];
  return keys ? pickSets(keys, roundSets(allSets, group)) : setsAtStation(group, station);
}

export type SlotTarget = { station: number; slot: number; setKey: string | null };

export function placeInSlot(current: FinalSet[], { slot, setKey }: SlotTarget): string[] {
  const own = current.map((set) => set.key);
  const from = setKey === null ? -1 : own.indexOf(setKey);
  if (setKey === null) {
    own.splice(slot, 1);
  } else if (from >= 0) {
    const to = Math.min(slot, own.length - 1);
    [own[from], own[to]] = [own[to], own[from]];
  } else if (slot < own.length) {
    own[slot] = setKey;
  } else {
    own.push(setKey);
  }
  return own.slice(0, SLOTS_PER_STATION);
}

export function setFinalsSlot(
  overrides: FinalsOverrides,
  group: FinalsGroup,
  allSets: FinalSet[],
  target: SlotTarget,
): FinalsOverrides {
  const keys = placeInSlot(effectiveSets(group, target.station, allSets, overrides), target);
  return { ...overrides, [group.id]: { ...(overrides[group.id] ?? {}), [String(target.station)]: keys } };
}

export function resetFinalsGroup(overrides: FinalsOverrides, groupId: string): FinalsOverrides {
  return Object.fromEntries(Object.entries(overrides).filter(([id]) => id !== groupId));
}

export function isReady(set: FinalSet): set is FinalSet & { teamIds: [string, string] } {
  return set.teamIds[0] !== null && set.teamIds[1] !== null;
}

export function roundExtras(
  sets: FinalSet[],
  group: FinalsGroup,
  stations: number[],
  overrides: FinalsOverrides,
  waves: FinalsWave[],
) {
  const sameRound = finalsGroups(roundSets(sets, group));
  const shown = new Set(
    stations.flatMap((station) => [
      ...sameRound.flatMap((g) => effectiveSets(g, station, sets, overrides).map((set) => set.key)),
      ...waves.flatMap((wave) => wave.assignments[String(station)] ?? []),
    ]),
  );
  const missing = (list: FinalSet[]) => list.filter((set) => !shown.has(set.key));
  const isStreamed = (set: FinalSet) => set.station !== null && stations.includes(set.station);
  const withoutStation = missing(roundSets(sets, group)).filter((set) => set.station === null);
  return {
    onStream: withoutStation.filter((set) => set.onStream),
    unassigned: withoutStation.filter((set) => !set.onStream),
    notStreamed: missing(group.sets).filter((set) => !isStreamed(set)),
    displaced: missing(group.sets).filter(isStreamed),
  };
}

export function isSameTournament(previous: Tournament, next: Tournament): boolean {
  const blockIds = new Set(previous.blocks.map((block) => block.id));
  return next.blocks.some((block) => blockIds.has(block.id));
}

export function carryOverFinals(
  previous: { tournament: Tournament; sets: FinalSet[] },
  next: Tournament,
): { tournament: Tournament; sets: FinalSet[] } {
  if (!isSameTournament(previous.tournament, next)) return { tournament: next, sets: [] };
  const teams = { ...next.teams };
  for (const teamId of previous.sets.flatMap((set) => set.teamIds)) {
    if (teamId !== null && previous.tournament.teams[teamId]) teams[teamId] ??= previous.tournament.teams[teamId];
  }
  return { tournament: { ...next, teams }, sets: previous.sets };
}
