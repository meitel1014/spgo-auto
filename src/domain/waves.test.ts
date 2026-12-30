import { describe, expect, it } from 'vitest';
import { wavePlanSchema } from '../schemas';
import type { Block } from '../schemas';
import { streamStations } from './stationNumbers';
import { applyCommand, assignBlock, emptyStation } from './stationState';
import { makeBlock, makeSettings, makeTournament } from './testFixtures';
import {
  autoWaveName,
  buildDefaultWaves,
  currentWaves,
  hasAssignments,
  isInProgress,
  isReflected,
  pruneWaves,
  setAssignment,
  nextLabel,
  renameWave,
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
    expect(nextLabel(waves, autoWaveName)).toBe('4');
    expect(nextLabel(waves.slice(1), autoWaveName)).toBe('4');
    expect(nextLabel([waves[0], waves[2]], autoWaveName)).toBe('4');
    expect(nextLabel([], autoWaveName)).toBe('1');
  });

  it('start.gg の記号と重ならない番号を付ける', () => {
    const waves = buildDefaultWaves(blocks(4, (i) => (i < 2 ? 'A' : '3')), TWO);
    expect(waves.map((w) => w.label)).toEqual(['A', '3']);
    expect(nextLabel(waves, autoWaveName)).toBe('4');
  });

  it('入力した名前は、WAVE を付けずにそのまま出す', () => {
    expect(waveName({ label: '5', name: '敗者復活' })).toBe('敗者復活');
  });

  it('自動の番号は、入力した名前とも重ならないものを選ぶ', () => {
    const waves = renameWave(buildDefaultWaves(blocks(4), TWO), 0, 'WAVE 3')!;
    expect(nextLabel(waves, autoWaveName)).toBe('4');
  });

  it('前後の空白を除いて保存し、空白だけなら自動の名前に戻す', () => {
    const waves = buildDefaultWaves(blocks(2), TWO);
    const named = renameWave(waves, 0, ' 午前 ')!;
    expect(named[0].name).toBe('午前');
    expect(renameWave(named, 0, '  ')).toStrictEqual(waves);
  });

  it('同じ行にある名前には変えられない', () => {
    const waves = buildDefaultWaves(blocks(4), TWO);
    expect(renameWave(waves, 0, 'WAVE 2')).toBeNull();
    const named = renameWave(waves, 1, '午後')!;
    expect(renameWave(named, 0, '午後')).toBeNull();
    expect(renameWave(named, 1, '午後')).toEqual(named);
  });

  it('戻る先の自動の名前がほかの WAVE に使われていれば、名前を消せない', () => {
    const swapped = renameWave(renameWave(buildDefaultWaves(blocks(4), TWO), 0, '午前')!, 1, 'WAVE 1')!;
    expect(renameWave(swapped, 0, '')).toBeNull();
  });

  it('割り当てを変えても、取得し直しても、名前は残る', () => {
    const named = renameWave(buildDefaultWaves(blocks(4), TWO), 0, '午前')!;
    expect(syncWaves(setAssignment(named, 0, 1, null), blocks(4), TWO)[0].name).toBe('午前');
  });

  it('名前のない保存済みの割り当て表も、そのまま読める', () => {
    const saved = { waves: buildDefaultWaves(blocks(2), TWO) };
    expect(wavePlanSchema.parse(saved)).toEqual(saved);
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

});

describe('反映の状態', () => {
  const [wave1, wave2] = buildDefaultWaves(blocks(6), THREE);
  const holding = (blockId: string | null, sequence: string[] = []) => ({ ...emptyStation(), blockId, sequence });

  it('割り当てたブロックを Station が持っていれば反映済み', () => {
    expect(isReflected(wave1, 3, holding('b2'))).toBe(true);
    expect(isReflected(wave1, 3, holding('b1'))).toBe(false);
    expect(isReflected(wave1, 3, holding(null))).toBe(false);
    expect(isReflected(wave1, 3, undefined)).toBe(false);
  });

  it('割り当てなしは、ブロックも決勝の試合も持っていないときだけ反映済み', () => {
    const wave = { ...wave1, assignments: { ...wave1.assignments, '3': null } };
    expect(isReflected(wave, 3, holding(null))).toBe(true);
    expect(isReflected(wave, 3, holding('b2'))).toBe(false);
    expect(isReflected(wave, 3, holding(null, ['finals:g:A']))).toBe(false);
  });

  it('Station が持っているブロックから、当てはまる WAVE をすべて求める', () => {
    const again = { ...wave2, assignments: { ...wave2.assignments, '3': 'b2' } };
    expect(currentWaves([wave1, wave2], 3, holding('b5'))).toEqual([wave2]);
    expect(currentWaves([wave1, again], 3, holding('b2'))).toEqual([wave1, again]);
    expect(currentWaves([wave1, wave2], 3, holding('b1'))).toEqual([]);
    expect(currentWaves([wave1, wave2], 3, holding(null))).toEqual([]);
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
    expect(syncWaves(edited, all, TWO)).toEqual(edited);
  });

  it('別の大会に切り替わって割り当てが 1 つも残らなければ、初期値から作り直す', () => {
    const previous = buildDefaultWaves(blocks(2), TWO);
    const next = blocks(4).map((block) => ({ ...block, id: `new-${block.id}` }));
    const synced = syncWaves(previous, next, TWO);
    expect(synced.map((w) => w.assignments)).toEqual([
      { '1': 'new-b1', '3': 'new-b2' },
      { '1': 'new-b3', '3': 'new-b4' },
    ]);
  });

  it('WAVE がまだなければ、初期値から作る', () => {
    expect(syncWaves([], blocks(2), TWO)).toHaveLength(1);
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

  it('飛ばしたカードに戻って決着し、後ろも決着済みなら進行中ではない', () => {
    let station = assignBlock(emptyStation(), block, makeSettings());
    for (const cursor of [1, 2, 0]) station = win(win({ ...station, cursor, current: station.sequence[cursor], advanceAt: null }));
    expect(isInProgress(station, 2)).toBe(false);
  });

  it('最後の配信カードが決着していれば進行中ではない', () => {
    let station = assignBlock(emptyStation(), block, makeSettings());
    station = { ...station, cursor: 2, current: station.sequence[2] };
    expect(isInProgress(win(win(station)), 2)).toBe(false);
  });
});
