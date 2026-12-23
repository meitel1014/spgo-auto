import { z } from 'zod';
import type { FinalSet, FinalsOverrides } from '../schemas';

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
        entrant: z
          .object({
            id: z.coerce.string(),
            name: z.string(),
            participants: z.array(z.object({ gamerTag: z.string().nullable() })).nullable(),
          })
          .nullable(),
      }),
    )
    .nullable(),
});

export type RawFinalSet = z.infer<typeof rawFinalSetSchema>;
export type RawEntrant = NonNullable<NonNullable<RawFinalSet['slots']>[number]['entrant']>;

export type FinalsGroup = {
  id: string;
  name: string;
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

export function mapFinalSet(raw: RawFinalSet, groupId: string): { set: FinalSet; entrants: RawEntrant[] } | null {
  if (!raw.identifier || raw.round === null || raw.round < 1) return null;
  const slots = [...(raw.slots ?? [])].sort((a, b) => (a.slotIndex ?? 0) - (b.slotIndex ?? 0));
  const entrants = slots.map((slot) => slot.entrant).filter((entrant): entrant is RawEntrant => entrant !== null);
  const { wave, station } = parseStationNumber(raw.station?.number);
  return {
    set: {
      key: `${FINALS_PREFIX}${groupId}:${raw.identifier}`,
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

const ROUND_NAMES: Record<string, string> = {
  'Quarter-Final': '準々決勝',
  'Semi-Final': '準決勝',
  Final: '決勝',
  'Grand Final': '決勝',
};

export function roundName(set: Pick<FinalSet, 'round' | 'roundText'>): string {
  return ROUND_NAMES[set.roundText] ?? `${set.round}回戦`;
}

export function finalsLabel(set: Pick<FinalSet, 'round' | 'roundText'>): string {
  return `決勝トーナメント ${roundName(set)}`;
}

export function isFinalsKey(cardKey: string | null | undefined): boolean {
  return Boolean(cardKey?.startsWith(FINALS_PREFIX));
}

export function finalsGroups(sets: FinalSet[]): FinalsGroup[] {
  const groups = new Map<string, FinalsGroup>();
  const ordered = [...sets].sort((a, b) => a.round - b.round || compareIdentifiers(a.identifier, b.identifier));
  for (const set of ordered) {
    if (set.station === null) continue;
    const id = `r${set.round}w${set.wave ?? 0}`;
    const name = finalsLabel(set) + (set.wave ? ` WAVE ${set.wave}` : '');
    const group = groups.get(id) ?? { id, name, round: set.round, wave: set.wave, sets: [] };
    group.sets.push(set);
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => a.round - b.round || (a.wave ?? 0) - (b.wave ?? 0));
}

export function setsAtStation(group: FinalsGroup, station: number): FinalSet[] {
  return group.sets.filter((set) => set.station === station);
}

export const SLOTS_PER_STATION = 2;

export function roundSets(sets: FinalSet[], round: number): FinalSet[] {
  return sets
    .filter((set) => set.round === round)
    .sort((a, b) => compareIdentifiers(a.identifier, b.identifier));
}

export function effectiveSets(
  group: FinalsGroup,
  station: number,
  allSets: FinalSet[],
  overrides: FinalsOverrides,
): FinalSet[] {
  const keys = overrides[group.id]?.[String(station)];
  if (!keys) return setsAtStation(group, station);
  const candidates = roundSets(allSets, group.round);
  return keys
    .map((key) => candidates.find((set) => set.key === key))
    .filter((set): set is FinalSet => set !== undefined);
}

export function setFinalsSlot(
  overrides: FinalsOverrides,
  group: FinalsGroup,
  allSets: FinalSet[],
  stations: number[],
  target: { station: number; slot: number; setKey: string | null },
): FinalsOverrides {
  const keysOf = (station: number) => effectiveSets(group, station, allSets, overrides).map((set) => set.key);
  const next: Record<string, string[]> = { ...(overrides[group.id] ?? {}) };
  if (target.setKey !== null) {
    for (const station of stations) {
      const keys = keysOf(station);
      if (station !== target.station && keys.includes(target.setKey)) {
        next[String(station)] = keys.filter((key) => key !== target.setKey);
      }
    }
  }
  const own = keysOf(target.station);
  const from = target.setKey === null ? -1 : own.indexOf(target.setKey);
  if (target.setKey === null) {
    own.splice(target.slot, 1);
  } else if (from >= 0) {
    const to = Math.min(target.slot, own.length - 1);
    [own[from], own[to]] = [own[to], own[from]];
  } else if (target.slot < own.length) {
    own[target.slot] = target.setKey;
  } else {
    own.push(target.setKey);
  }
  next[String(target.station)] = own.slice(0, SLOTS_PER_STATION);
  return { ...overrides, [group.id]: next };
}

export function resetFinalsGroup(overrides: FinalsOverrides, groupId: string): FinalsOverrides {
  return Object.fromEntries(Object.entries(overrides).filter(([id]) => id !== groupId));
}

export function isReady(set: FinalSet): set is FinalSet & { teamIds: [string, string] } {
  return set.teamIds[0] !== null && set.teamIds[1] !== null;
}

export function roundExtras(sets: FinalSet[], group: FinalsGroup, stations: number[]) {
  const sameRound = sets.filter((set) => set.round === group.round);
  return {
    onStream: sameRound.filter((set) => set.station === null && set.onStream),
    unassigned: sameRound.filter((set) => set.station === null && !set.onStream),
    notStreamed: group.sets.filter((set) => set.station !== null && !stations.includes(set.station)),
  };
}
