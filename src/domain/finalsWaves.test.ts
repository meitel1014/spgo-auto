import { describe, expect, it } from 'vitest';
import type { FinalsWave } from '../schemas';
import {
  addFinalsWave,
  finalsTabs,
  renameFinalsWave,
  setFinalsWaveSlot,
  setsByRound,
  tabCandidates,
  tabSets,
} from './finalsWaves';
import { makeFinalSet } from './testFixtures';

const sets = [
  makeFinalSet('A', 1, 101),
  makeFinalSet('AG', 2, 1),
  makeFinalSet('BI', 5, null, { roundText: 'Semi-Final', onStream: true }),
  makeFinalSet('BJ', 5, null, { roundText: 'Semi-Final', onStream: true }),
  makeFinalSet('BK', 6, null, { roundText: 'Final', onStream: true, teamIds: [null, null] }),
];
const key = (identifier: string) => `finals:g:${identifier}`;
const added = addFinalsWave([], 'x');
const put = (waves: FinalsWave[], station: number, slot: number, identifier: string | null) =>
  setFinalsWaveSlot(waves, 'x', sets, { station, slot, setKey: identifier && key(identifier) });
const ids = (waves: FinalsWave[], station: number, from = sets) =>
  tabSets(finalsTabs(from, waves).at(-1)!, station, from, {}).map((set) => set.identifier);

describe('決勝の行のボタン', () => {
  it('追加した WAVE は start.gg のまとまりのあとに並び、ボタンの名前から決勝トーナメントを省く', () => {
    expect(finalsTabs(sets, added).map((tab) => [tab.id, tab.name, tab.fullName])).toEqual([
      ['9:r1w1', '1回戦 WAVE 1', '決勝トーナメント 1回戦 WAVE 1'],
      ['9:r2w0', '2回戦', '決勝トーナメント 2回戦'],
      ['x', '追加 WAVE 1', '決勝トーナメント 追加 WAVE 1'],
    ]);
  });

  it('フェーズが 2 つ以上ある大会では、start.gg のまとまりにフェーズの名前を残す', () => {
    const lower = makeFinalSet('A', 1, 1, { key: 'finals:l:A', phase: { id: '10', name: '下位', order: 3 } });
    expect(finalsTabs([...sets, lower], []).map((tab) => tab.name)).toEqual(['決勝 1回戦 WAVE 1', '決勝 2回戦', '下位 1回戦']);
  });

  it('選べる試合は、start.gg のまとまりでは同じラウンド、追加した WAVE では決勝の全試合', () => {
    const candidates = finalsTabs(sets, added).map((tab) => tabCandidates(tab, sets).map((set) => set.identifier));
    expect(candidates).toEqual([['A'], ['AG'], ['A', 'AG', 'BI', 'BJ', 'BK']]);
  });
});

describe('追加した WAVE の割り当て', () => {
  it('追加した直後は、どの Station にも試合がない', () => {
    expect([1, 3].map((station) => ids(added, station))).toEqual([[], []]);
  });

  it('番号のない準決勝の試合も Station に入れられる', () => {
    const waves = put(put(added, 3, 0, 'BI'), 3, 1, 'BJ');
    expect(ids(waves, 3)).toEqual(['BI', 'BJ']);
    expect(ids(waves, 1)).toEqual([]);
  });

  it('入れ替えと取り外しは、start.gg のまとまりと同じ規則に従う', () => {
    const waves = put(put(added, 1, 0, 'BI'), 1, 1, 'BJ');
    expect(ids(put(waves, 1, 0, 'BJ'), 1)).toEqual(['BJ', 'BI']);
    expect(ids(put(waves, 1, 0, null), 1)).toEqual(['BJ']);
  });

  it('ほかの追加した WAVE の割り当ては変えない', () => {
    const waves = put(addFinalsWave(added, 'y'), 1, 0, 'BI');
    expect(ids(waves, 1)).toEqual([]);
    expect(waves[0].assignments).toEqual({ '1': [key('BI')] });
  });

  it('取得し直してなくなった試合だけが割り当てから外れる', () => {
    const waves = put(put(added, 1, 0, 'BI'), 1, 1, 'BJ');
    expect(ids(waves, 1, sets.filter((set) => set.identifier !== 'BI'))).toEqual(['BJ']);
  });
});

describe('追加した WAVE の名前', () => {
  const two = addFinalsWave(added, 'y');

  it('番号を順に付け、入力した名前とも重ならないものを選ぶ', () => {
    expect(finalsTabs([], two).map((tab) => tab.name)).toEqual(['追加 WAVE 1', '追加 WAVE 2']);
    const named = renameFinalsWave(added, 'x', '追加 WAVE 2', sets)!;
    expect(finalsTabs([], addFinalsWave(named, 'y')).map((tab) => tab.name)).toEqual(['追加 WAVE 2', '追加 WAVE 3']);
  });

  it('入力した名前をそのまま出し、空白だけなら自動の名前に戻す', () => {
    const named = renameFinalsWave(two, 'x', ' 準決勝 ', sets)!;
    expect(finalsTabs(sets, named).slice(-2).map((tab) => [tab.name, tab.fullName])).toEqual([
      ['準決勝', '決勝トーナメント 準決勝'],
      ['追加 WAVE 2', '決勝トーナメント 追加 WAVE 2'],
    ]);
    expect(renameFinalsWave(named, 'x', '　', sets)).toStrictEqual(two);
  });

  it('start.gg のボタンを含めて、同じ行にある名前には変えられない', () => {
    expect(renameFinalsWave(two, 'x', '2回戦', sets)).toBeNull();
    expect(renameFinalsWave(two, 'x', '追加 WAVE 2', sets)).toBeNull();
    expect(renameFinalsWave(two, 'x', '追加 WAVE 1', sets)).not.toBeNull();
  });
});

describe('選択肢の見出し', () => {
  it('ラウンドの順に分ける', () => {
    expect(setsByRound(sets).map(({ name, sets: list }) => [name, list.map((set) => set.identifier)])).toEqual([
      ['1回戦', ['A']],
      ['2回戦', ['AG']],
      ['準決勝', ['BI', 'BJ']],
      ['決勝', ['BK']],
    ]);
  });

  it('フェーズが 2 つ以上ある大会では、フェーズの名前を付けて分ける', () => {
    const lower = makeFinalSet('A', 1, 1, { key: 'finals:l:A', phase: { id: '10', name: '下位', order: 3 } });
    expect(setsByRound([lower, sets[0]]).map(({ name }) => name)).toEqual(['決勝 1回戦', '下位 1回戦']);
  });
});
