import { describe, expect, it } from 'vitest';
import type { Block } from '../schemas';
import { streamStations } from './stationNumbers';
import { applyCommand, assignBlock, emptyStation } from './stationState';
import { makeBlock, makeSettings, makeTournament } from './testFixtures';
import {
  buildDefaultWaves,
  clearChangedReflections,
  hasAssignments,
  isInProgress,
  pruneWaves,
  setAssignment,
  nextWaveLabel,
  syncWaves,
  unassignedBlocks,
  waveName,
} from './waves';

function blocks(count: number, wave: (index: number) => string | null = () => null): Block[] {
  return Array.from({ length: count }, (_, i) => ({ ...makeBlock(`b${i + 1}`, 4), wave: wave(i) }));
}

const TWO = [1, 3];
const THREE = [1, 3, 5];

describe('buildDefaultWaves', () => {
  it('start.gg に WAVE がなければ、並び順に Station の数ずつ区切って Station 1 から割り当てる', () => {
    const waves = buildDefaultWaves(blocks(5), TWO);
    expect(waves.map(waveName)).toEqual(['WAVE 1', 'WAVE 2', 'WAVE 3']);
    expect(waves[0].assignments).toEqual({ '1': 'b1', '3': 'b2' });
    expect(waves[2].assignments).toEqual({ '1': 'b5', '3': null });
  });

  it('start.gg に WAVE があれば、それで区切る', () => {
    const waves = buildDefaultWaves(blocks(4, (i) => (i < 3 ? 'A' : 'B')), TWO);
    expect(waves.map(waveName)).toEqual(['WAVE A', 'WAVE B']);
    expect(waves[0].assignments).toEqual({ '1': 'b1', '3': 'b2' });
    expect(waves[1].assignments).toEqual({ '1': 'b4', '3': null });
  });

  it('Station より多いブロックは、どの Station にも割り当てない', () => {
    const all = blocks(4, () => 'A');
    const waves = buildDefaultWaves(all, TWO);
    expect(unassignedBlocks(waves, all).map((b) => b.id)).toEqual(['b3', 'b4']);
  });

  it('ブロックがなければ WAVE を作らない', () => {
    expect(buildDefaultWaves([], streamStations(16))).toEqual([]);
  });
});

describe('WAVE の名前', () => {
  it('保存するのは番号や記号だけで、表示するときに WAVE を付ける', () => {
    const [wave] = buildDefaultWaves(blocks(2), TWO);
    expect(wave.label).toBe('1');
    expect(waveName(wave)).toBe('WAVE 1');
  });

  it('追加する WAVE には、使われていない最小の番号を付ける', () => {
    const waves = buildDefaultWaves(blocks(6), TWO);
    expect(nextWaveLabel(waves)).toBe('4');
    expect(nextWaveLabel(waves.slice(1))).toBe('4');
    expect(nextWaveLabel([waves[0], waves[2]])).toBe('4');
    expect(nextWaveLabel([])).toBe('1');
  });

  it('start.gg の記号と重ならない番号を付ける', () => {
    const waves = buildDefaultWaves(blocks(4, (i) => (i < 2 ? 'A' : '3')), TWO);
    expect(waves.map((w) => w.label)).toEqual(['A', '3']);
    expect(nextWaveLabel(waves)).toBe('4');
  });
});

describe('割り当ての編集', () => {
  it('同じブロックを複数の Station に割り当てられる', () => {
    const waves = setAssignment(buildDefaultWaves(blocks(4), TWO), 0, 3, 'b1');
    expect(waves[0].assignments).toEqual({ '1': 'b1', '3': 'b1' });
    expect(waves[1].assignments).toEqual({ '1': 'b3', '3': 'b4' });
  });

  it('ほかの WAVE に入っているブロックも選べる', () => {
    const waves = setAssignment(buildDefaultWaves(blocks(4), TWO), 0, 3, 'b4');
    expect(waves[0].assignments).toEqual({ '1': 'b1', '3': 'b4' });
    expect(waves[1].assignments).toEqual({ '1': 'b3', '3': 'b4' });
  });

  it('割り当てを外せる', () => {
    expect(setAssignment(buildDefaultWaves(blocks(2), TWO), 0, 1, null)[0].assignments).toEqual({ '1': null, '3': 'b2' });
  });

  it('再取得でなくなったブロックの割り当てを外し、Station の数の変更にも合わせる', () => {
    const all = blocks(4);
    const waves = pruneWaves(buildDefaultWaves(all, TWO), all.slice(1), THREE);
    expect(waves[0].assignments).toEqual({ '1': null, '3': 'b2', '5': null });
  });

  it('反映済みの WAVE で割り当てが変わった Station は、未反映に戻す', () => {
    const before = buildDefaultWaves(blocks(6), THREE);
    const after = setAssignment(before, 0, 3, 'b1');
    const reflected = { '1': 0, '3': 0, '5': 0 };
    expect(clearChangedReflections(reflected, 0, before[0], after[0])).toEqual({ '1': 0, '3': null, '5': 0 });
  });

  it('別の WAVE を反映している Station は、割り当てが変わってもそのままにする', () => {
    const before = buildDefaultWaves(blocks(6), THREE);
    const after = setAssignment(before, 1, 1, null);
    const reflected = { '1': 0, '3': 1, '5': null };
    expect(clearChangedReflections(reflected, 1, before[1], after[1])).toEqual(reflected);
  });
});

describe('hasAssignments', () => {
  it('どの Station にもブロックがない割り当て表を見分ける', () => {
    const all = blocks(2);
    expect(hasAssignments(buildDefaultWaves(all, TWO))).toBe(true);
    expect(hasAssignments(pruneWaves(buildDefaultWaves(all, TWO), [], TWO))).toBe(false);
    expect(hasAssignments([])).toBe(false);
  });
});

describe('syncWaves', () => {
  it('取得し直しても、編集した割り当てを残す', () => {
    const all = blocks(4);
    const edited = setAssignment(buildDefaultWaves(all, TWO), 0, 1, null);
    expect(syncWaves(edited, all, TWO)).toEqual({ waves: edited, rebuilt: false });
  });

  it('別の大会に切り替わって割り当てが 1 つも残らなければ、初期値から作り直す', () => {
    const previous = buildDefaultWaves(blocks(2), TWO);
    const next = blocks(4).map((block) => ({ ...block, id: `new-${block.id}` }));
    const synced = syncWaves(previous, next, TWO);
    expect(synced.rebuilt).toBe(true);
    expect(synced.waves.map((w) => w.assignments)).toEqual([
      { '1': 'new-b1', '3': 'new-b2' },
      { '1': 'new-b3', '3': 'new-b4' },
    ]);
  });

  it('WAVE がまだなければ、初期値から作る', () => {
    expect(syncWaves([], blocks(2), TWO).waves).toHaveLength(1);
  });
});

describe('isInProgress', () => {
  const block = makeBlock('b', 4);
  const ctx = { tournament: makeTournament([block]), settings: makeSettings(), now: 0 };
  const win = (station: ReturnType<typeof emptyStation>) => {
    const result = applyCommand(station, { type: 'adjustWin', side: 'alpha', delta: 1 }, ctx);
    if (!result.ok) throw new Error(result.error);
    return result.station;
  };

  it('カードがない Station は進行中ではない', () => {
    expect(isInProgress(emptyStation(), 2)).toBe(false);
    expect(isInProgress(undefined, 2)).toBe(false);
  });

  it('決着していないカードがある Station は進行中', () => {
    expect(isInProgress(assignBlock(emptyStation(), block, makeSettings()), 2)).toBe(true);
  });

  it('決着していても、後ろに配信カードが残っていれば進行中', () => {
    const decided = win(win(assignBlock(emptyStation(), block, makeSettings())));
    expect(isInProgress(decided, 2)).toBe(true);
  });

  it('最後の配信カードが決着していれば進行中ではない', () => {
    let station = assignBlock(emptyStation(), block, makeSettings());
    station = { ...station, cursor: 2, current: station.sequence[2] };
    expect(isInProgress(win(win(station)), 2)).toBe(false);
  });
});
