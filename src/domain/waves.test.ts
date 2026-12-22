import { describe, expect, it } from 'vitest';
import type { Block } from '../schemas';
import { applyCommand, assignBlock, emptyTable } from './tableState';
import { makeBlock, makeSettings, makeTournament } from './testFixtures';
import {
  buildDefaultWaves,
  clearChangedReflections,
  hasAssignments,
  isInProgress,
  pruneWaves,
  setAssignment,
  syncWaves,
  unassignedBlocks,
} from './waves';

function blocks(count: number, wave: (index: number) => string | null = () => null): Block[] {
  return Array.from({ length: count }, (_, i) => ({ ...makeBlock(`b${i + 1}`, 4), wave: wave(i) }));
}

describe('buildDefaultWaves', () => {
  it('start.gg に wave がなければ、並び順に卓数ずつ区切って卓 1 から割り当てる', () => {
    const waves = buildDefaultWaves(blocks(5), 2);
    expect(waves.map((w) => w.name)).toEqual(['wave 1', 'wave 2', 'wave 3']);
    expect(waves[0].assignments).toEqual({ '1': 'b1', '2': 'b2' });
    expect(waves[2].assignments).toEqual({ '1': 'b5', '2': null });
  });

  it('start.gg に wave があれば、それで区切る', () => {
    const waves = buildDefaultWaves(blocks(4, (i) => (i < 3 ? 'A' : 'B')), 2);
    expect(waves.map((w) => w.name)).toEqual(['wave A', 'wave B']);
    expect(waves[0].assignments).toEqual({ '1': 'b1', '2': 'b2' });
    expect(waves[1].assignments).toEqual({ '1': 'b4', '2': null });
  });

  it('卓より多いブロックは、どの卓にも割り当てない', () => {
    const all = blocks(4, () => 'A');
    const waves = buildDefaultWaves(all, 2);
    expect(unassignedBlocks(waves, all).map((b) => b.id)).toEqual(['b3', 'b4']);
  });

  it('ブロックがなければ wave を作らない', () => {
    expect(buildDefaultWaves([], 16)).toEqual([]);
  });
});

describe('割り当ての編集', () => {
  it('同じ wave で別の卓に割り当て済みのブロックを選ぶと、元の卓から外す', () => {
    const waves = setAssignment(buildDefaultWaves(blocks(4), 2), 0, 2, 'b1');
    expect(waves[0].assignments).toEqual({ '1': null, '2': 'b1' });
    expect(waves[1].assignments).toEqual({ '1': 'b3', '2': 'b4' });
  });

  it('割り当てを外せる', () => {
    expect(setAssignment(buildDefaultWaves(blocks(2), 2), 0, 1, null)[0].assignments).toEqual({ '1': null, '2': 'b2' });
  });

  it('再取得でなくなったブロックの割り当てを外し、卓数の変更にも合わせる', () => {
    const all = blocks(4);
    const waves = pruneWaves(buildDefaultWaves(all, 2), all.slice(1), 3);
    expect(waves[0].assignments).toEqual({ '1': null, '2': 'b2', '3': null });
  });

  it('反映済みの wave で割り当てが変わった卓は、未反映に戻す', () => {
    const before = buildDefaultWaves(blocks(6), 3);
    const after = setAssignment(before, 0, 2, 'b1');
    const reflected = { '1': 0, '2': 0, '3': 0 };
    expect(clearChangedReflections(reflected, 0, before[0], after[0])).toEqual({ '1': null, '2': null, '3': 0 });
  });

  it('別の wave を反映している卓は、割り当てが変わってもそのままにする', () => {
    const before = buildDefaultWaves(blocks(6), 3);
    const after = setAssignment(before, 1, 1, null);
    const reflected = { '1': 0, '2': 1, '3': null };
    expect(clearChangedReflections(reflected, 1, before[1], after[1])).toEqual(reflected);
  });
});

describe('hasAssignments', () => {
  it('どの卓にもブロックがない割り当て表を見分ける', () => {
    const all = blocks(2);
    expect(hasAssignments(buildDefaultWaves(all, 2))).toBe(true);
    expect(hasAssignments(pruneWaves(buildDefaultWaves(all, 2), [], 2))).toBe(false);
    expect(hasAssignments([])).toBe(false);
  });
});

describe('syncWaves', () => {
  it('取得し直しても、編集した割り当てを残す', () => {
    const all = blocks(4);
    const edited = setAssignment(buildDefaultWaves(all, 2), 0, 1, null);
    expect(syncWaves(edited, all, 2)).toEqual({ waves: edited, rebuilt: false });
  });

  it('別の大会に切り替わって割り当てが 1 つも残らなければ、初期値から作り直す', () => {
    const previous = buildDefaultWaves(blocks(2), 2);
    const next = blocks(4).map((block) => ({ ...block, id: `new-${block.id}` }));
    const synced = syncWaves(previous, next, 2);
    expect(synced.rebuilt).toBe(true);
    expect(synced.waves.map((w) => w.assignments)).toEqual([
      { '1': 'new-b1', '2': 'new-b2' },
      { '1': 'new-b3', '2': 'new-b4' },
    ]);
  });

  it('wave がまだなければ、初期値から作る', () => {
    expect(syncWaves([], blocks(2), 2).waves).toHaveLength(1);
  });
});

describe('isInProgress', () => {
  const block = makeBlock('b', 4);
  const ctx = { tournament: makeTournament([block]), settings: makeSettings(), now: 0 };
  const win = (table: ReturnType<typeof emptyTable>) => {
    const result = applyCommand(table, { type: 'adjustWin', side: 'alpha', delta: 1 }, ctx);
    if (!result.ok) throw new Error(result.error);
    return result.table;
  };

  it('カードがない卓は進行中ではない', () => {
    expect(isInProgress(emptyTable(), 2)).toBe(false);
    expect(isInProgress(undefined, 2)).toBe(false);
  });

  it('決着していないカードがある卓は進行中', () => {
    expect(isInProgress(assignBlock(emptyTable(), block, makeSettings()), 2)).toBe(true);
  });

  it('決着していても、後ろに配信カードが残っていれば進行中', () => {
    const decided = win(win(assignBlock(emptyTable(), block, makeSettings())));
    expect(isInProgress(decided, 2)).toBe(true);
  });

  it('最後の配信カードが決着していれば進行中ではない', () => {
    let table = assignBlock(emptyTable(), block, makeSettings());
    table = { ...table, cursor: 2, current: table.sequence[2] };
    expect(isInProgress(win(win(table)), 2)).toBe(false);
  });
});
