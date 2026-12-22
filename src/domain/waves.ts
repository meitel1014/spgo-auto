import type { Block, TableState, Wave } from '../schemas';
import { currentCard, isDecided } from './tableState';

function emptyAssignments(tableCount: number): Record<string, string | null> {
  return Object.fromEntries(Array.from({ length: tableCount }, (_, i) => [String(i + 1), null]));
}

function waveOf(name: string, blocks: Block[], tableCount: number): Wave {
  const assignments = emptyAssignments(tableCount);
  blocks.slice(0, tableCount).forEach((block, i) => {
    assignments[String(i + 1)] = block.id;
  });
  return { name, assignments };
}

export function buildDefaultWaves(blocks: Block[], tableCount: number): Wave[] {
  if (blocks.length === 0) return [];
  if (blocks.every((block) => block.wave !== null)) {
    const groups = new Map<string, Block[]>();
    for (const block of blocks) {
      groups.set(block.wave!, [...(groups.get(block.wave!) ?? []), block]);
    }
    return [...groups].map(([identifier, members]) => waveOf(`wave ${identifier}`, members, tableCount));
  }
  const waves: Wave[] = [];
  for (let start = 0; start < blocks.length; start += tableCount) {
    waves.push(waveOf(`wave ${waves.length + 1}`, blocks.slice(start, start + tableCount), tableCount));
  }
  return waves;
}

export function hasAssignments(waves: Wave[]): boolean {
  return waves.some((wave) => Object.values(wave.assignments).some((blockId) => blockId !== null));
}

export function pruneWaves(waves: Wave[], blocks: Block[], tableCount: number): Wave[] {
  const known = new Set(blocks.map((block) => block.id));
  return waves.map((wave) => {
    const assignments = emptyAssignments(tableCount);
    for (const table of Object.keys(assignments)) {
      const blockId = wave.assignments[table] ?? null;
      assignments[table] = blockId !== null && known.has(blockId) ? blockId : null;
    }
    return { ...wave, assignments };
  });
}

export function syncWaves(
  waves: Wave[],
  blocks: Block[],
  tableCount: number,
): { waves: Wave[]; rebuilt: boolean } {
  const pruned = pruneWaves(waves, blocks, tableCount);
  if (hasAssignments(pruned)) return { waves: pruned, rebuilt: false };
  return { waves: buildDefaultWaves(blocks, tableCount), rebuilt: true };
}

export function setAssignment(waves: Wave[], waveIndex: number, table: number, blockId: string | null): Wave[] {
  return waves.map((wave, index) => {
    if (index !== waveIndex) return wave;
    const assignments = { ...wave.assignments };
    if (blockId !== null) {
      for (const key of Object.keys(assignments)) {
        if (assignments[key] === blockId) assignments[key] = null;
      }
    }
    assignments[String(table)] = blockId;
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
    Object.entries(reflected).map(([table, index]) => {
      const changed = (before.assignments[table] ?? null) !== (after.assignments[table] ?? null);
      return [table, index === waveIndex && changed ? null : index];
    }),
  );
}

export function unassignedBlocks(waves: Wave[], blocks: Block[]): Block[] {
  const assigned = new Set(waves.flatMap((wave) => Object.values(wave.assignments)));
  return blocks.filter((block) => !assigned.has(block.id));
}

export function isInProgress(table: TableState | undefined, winTarget: number): boolean {
  if (!table) return false;
  const card = currentCard(table);
  if (!card) return false;
  return !isDecided(card, winTarget) || table.cursor < table.sequence.length - 1;
}
