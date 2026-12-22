import type { Block, StationState, Wave } from '../schemas';
import { currentCard, isDecided } from './stationState';

function emptyAssignments(stations: number[]): Record<string, string | null> {
  return Object.fromEntries(stations.map((station) => [String(station), null]));
}

export function waveName(wave: Pick<Wave, 'label'>): string {
  return `WAVE ${wave.label}`;
}

export function nextWaveLabel(waves: Wave[]): string {
  const used = new Set(waves.map((wave) => wave.label));
  let next = waves.length + 1;
  while (used.has(String(next))) next++;
  return String(next);
}

function waveOf(label: string, blocks: Block[], stations: number[]): Wave {
  const assignments = emptyAssignments(stations);
  blocks.slice(0, stations.length).forEach((block, i) => {
    assignments[String(stations[i])] = block.id;
  });
  return { label, assignments };
}

export function buildDefaultWaves(blocks: Block[], stations: number[]): Wave[] {
  if (blocks.length === 0) return [];
  if (blocks.every((block) => block.wave !== null)) {
    const groups = new Map<string, Block[]>();
    for (const block of blocks) {
      groups.set(block.wave!, [...(groups.get(block.wave!) ?? []), block]);
    }
    return [...groups].map(([identifier, members]) => waveOf(identifier, members, stations));
  }
  const waves: Wave[] = [];
  for (let start = 0; start < blocks.length; start += stations.length) {
    waves.push(waveOf(String(waves.length + 1), blocks.slice(start, start + stations.length), stations));
  }
  return waves;
}

export function hasAssignments(waves: Wave[]): boolean {
  return waves.some((wave) => Object.values(wave.assignments).some((blockId) => blockId !== null));
}

export function pruneWaves(waves: Wave[], blocks: Block[], stations: number[]): Wave[] {
  const known = new Set(blocks.map((block) => block.id));
  return waves.map((wave) => {
    const assignments = emptyAssignments(stations);
    for (const station of Object.keys(assignments)) {
      const blockId = wave.assignments[station] ?? null;
      assignments[station] = blockId !== null && known.has(blockId) ? blockId : null;
    }
    return { ...wave, assignments };
  });
}

export function syncWaves(
  waves: Wave[],
  blocks: Block[],
  stations: number[],
): { waves: Wave[]; rebuilt: boolean } {
  const pruned = pruneWaves(waves, blocks, stations);
  if (hasAssignments(pruned)) return { waves: pruned, rebuilt: false };
  return { waves: buildDefaultWaves(blocks, stations), rebuilt: true };
}

export function setAssignment(waves: Wave[], waveIndex: number, station: number, blockId: string | null): Wave[] {
  return waves.map((wave, index) => {
    if (index !== waveIndex) return wave;
    const assignments = { ...wave.assignments };
    if (blockId !== null) {
      for (const key of Object.keys(assignments)) {
        if (assignments[key] === blockId) assignments[key] = null;
      }
    }
    assignments[String(station)] = blockId;
    return { ...wave, assignments };
  });
}

export function clearChangedReflections(
  reflected: Record<string, number | null>,
  waveIndex: number,
  before: Wave,
  after: Wave,
): Record<string, number | null> {
  return Object.fromEntries(
    Object.entries(reflected).map(([station, index]) => {
      const changed = (before.assignments[station] ?? null) !== (after.assignments[station] ?? null);
      return [station, index === waveIndex && changed ? null : index];
    }),
  );
}

export function unassignedBlocks(waves: Wave[], blocks: Block[]): Block[] {
  const assigned = new Set(waves.flatMap((wave) => Object.values(wave.assignments)));
  return blocks.filter((block) => !assigned.has(block.id));
}

export function isInProgress(station: StationState | undefined, winTarget: number): boolean {
  if (!station) return false;
  const card = currentCard(station);
  if (!card) return false;
  return !isDecided(card, winTarget) || station.cursor < station.sequence.length - 1;
}
