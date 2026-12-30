import type { Block, StationState, Wave } from '../schemas';
import { currentCard, isDecided, undecidedAhead } from './stationState';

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

export function syncWaves(waves: Wave[], blocks: Block[], stations: number[]): Wave[] {
  const pruned = pruneWaves(waves, blocks, stations);
  return hasAssignments(pruned) ? pruned : buildDefaultWaves(blocks, stations);
}

export function setAssignment(waves: Wave[], waveIndex: number, station: number, blockId: string | null): Wave[] {
  return waves.map((wave, index) => {
    if (index !== waveIndex) return wave;
    return { ...wave, assignments: { ...wave.assignments, [String(station)]: blockId } };
  });
}

export function isReflected(wave: Wave, station: number, state: StationState | undefined): boolean {
  if (!state) return false;
  const blockId = wave.assignments[String(station)] ?? null;
  return blockId === null ? state.blockId === null && state.sequence.length === 0 : state.blockId === blockId;
}

export function currentWaves(waves: Wave[], station: number, state: StationState | undefined): Wave[] {
  const blockId = state?.blockId;
  return blockId ? waves.filter((wave) => wave.assignments[String(station)] === blockId) : [];
}

export function unassignedBlocks(waves: Wave[], blocks: Block[]): Block[] {
  const assigned = new Set(waves.flatMap((wave) => Object.values(wave.assignments)));
  return blocks.filter((block) => !assigned.has(block.id));
}

export function isInProgress(station: StationState | undefined, winTarget: number): boolean {
  if (!station) return false;
  const card = currentCard(station);
  if (!card) return false;
  return !isDecided(card, winTarget) || undecidedAhead(station, winTarget) > 0;
}
