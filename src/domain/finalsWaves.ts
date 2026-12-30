import type { FinalSet, FinalsOverrides, FinalsWave } from '../schemas';
import {
  compareSets,
  effectiveSets,
  FINALS_LABEL,
  finalsGroups,
  hasSeveralPhases,
  pickSets,
  placeInSlot,
  roundName,
  roundSets,
  type FinalsGroup,
  type SlotTarget,
} from './finals';
import { nextLabel, withName } from './waves';

export type FinalsTab = { id: string; name: string; fullName: string } & (
  | { kind: 'round'; group: FinalsGroup }
  | { kind: 'wave'; wave: FinalsWave }
);

export function autoFinalsWaveName(label: string): string {
  return `追加 WAVE ${label}`;
}

export function finalsTabs(sets: FinalSet[], waves: FinalsWave[]): FinalsTab[] {
  return [
    ...finalsGroups(sets).map((group) => ({
      kind: 'round' as const,
      id: group.id,
      name: group.shortName,
      fullName: group.name,
      group,
    })),
    ...waves.map((wave) => {
      const name = wave.name ?? autoFinalsWaveName(wave.label);
      return { kind: 'wave' as const, id: wave.id, name, fullName: `${FINALS_LABEL} ${name}`, wave };
    }),
  ];
}

function waveSets(wave: FinalsWave, station: number, sets: FinalSet[]): FinalSet[] {
  return pickSets(wave.assignments[String(station)] ?? [], sets);
}

export function tabSets(tab: FinalsTab, station: number, sets: FinalSet[], overrides: FinalsOverrides): FinalSet[] {
  return tab.kind === 'round' ? effectiveSets(tab.group, station, sets, overrides) : waveSets(tab.wave, station, sets);
}

export function tabCandidates(tab: FinalsTab, sets: FinalSet[]): FinalSet[] {
  return tab.kind === 'round' ? roundSets(sets, tab.group) : [...sets].sort(compareSets);
}

export function setsByRound(sets: FinalSet[]): { name: string; sets: FinalSet[] }[] {
  const severalPhases = hasSeveralPhases(sets);
  const rounds = new Map<string, { name: string; sets: FinalSet[] }>();
  for (const set of [...sets].sort(compareSets)) {
    const id = `${set.phase.id}:${set.round}`;
    const name = severalPhases ? `${set.phase.name} ${roundName(set)}` : roundName(set);
    const round = rounds.get(id) ?? { name, sets: [] };
    round.sets.push(set);
    rounds.set(id, round);
  }
  return [...rounds.values()];
}

export function addFinalsWave(waves: FinalsWave[], id: string): FinalsWave[] {
  return [...waves, { id, label: nextLabel(waves, autoFinalsWaveName), assignments: {} }];
}

export function setFinalsWaveSlot(
  waves: FinalsWave[],
  id: string,
  sets: FinalSet[],
  target: SlotTarget,
): FinalsWave[] {
  return waves.map((wave) => {
    if (wave.id !== id) return wave;
    const keys = placeInSlot(waveSets(wave, target.station, sets), target);
    return { ...wave, assignments: { ...wave.assignments, [String(target.station)]: keys } };
  });
}

export function renameFinalsWave(
  waves: FinalsWave[],
  id: string,
  name: string,
  sets: FinalSet[],
): FinalsWave[] | null {
  const renamed = waves.map((wave) => (wave.id === id ? withName(wave, name) : wave));
  const tabs = finalsTabs(sets, renamed);
  const own = tabs.find((tab) => tab.id === id);
  return tabs.some((tab) => tab.id !== id && tab.name === own?.name) ? null : renamed;
}
