import { describe, expect, it } from 'vitest';
import type { FinalsWave } from '../schemas';
import { FINALS_PHASE as PHASE, makeBlock, makeFinalSet as set, makeTournament } from './testFixtures';
import {
  carryOverFinals,
  compareIdentifiers,
  effectiveSets,
  finalsGroups,
  finalsLabel,
  isFinalsKey,
  isReady,
  mapFinalSet,
  parseStationNumber,
  rawFinalSetSchema,
  resetFinalsGroup,
  roundExtras,
  roundSets,
  setFinalsSlot,
  setsAtStation,
} from './finals';
import { addFinalsWave, setFinalsWaveSlot } from './finalsWaves';

function raw(overrides: Record<string, unknown>) {
  return rawFinalSetSchema.parse({
    identifier: 'A',
    round: 1,
    fullRoundText: 'Round 1',
    station: { number: 101 },
    stream: null,
    slots: [
      { slotIndex: 1, entrant: { id: 22, name: 'した', participants: [{ gamerTag: 'b' }] } },
      { slotIndex: 0, entrant: { id: 11, name: 'うえ', participants: [{ gamerTag: 'a' }] } },
    ],
    ...overrides,
  });
}

describe('parseStationNumber', () => {
  it('3 桁の番号は、百の位を WAVE、下 2 桁を Station として読む', () => {
    expect(parseStationNumber(101)).toEqual({ wave: 1, station: 1 });
    expect(parseStationNumber(108)).toEqual({ wave: 1, station: 8 });
    expect(parseStationNumber(205)).toEqual({ wave: 2, station: 5 });
    expect(parseStationNumber(216)).toEqual({ wave: 2, station: 16 });
  });

  it('2 桁までの番号は、WAVE なしの Station として読む', () => {
    expect(parseStationNumber(7)).toEqual({ wave: null, station: 7 });
    expect(parseStationNumber(15)).toEqual({ wave: null, station: 15 });
  });

  it('番号がなければ、どちらも空にする', () => {
    expect(parseStationNumber(null)).toEqual({ wave: null, station: null });
    expect(parseStationNumber(undefined)).toEqual({ wave: null, station: null });
  });
});

describe('mapFinalSet', () => {
  it('上の枠を先にして、Station と WAVE を読み取る', () => {
    const mapped = mapFinalSet(raw({}), 'g', PHASE)!;
    expect(mapped.set).toEqual({
      key: 'finals:g:A',
      phase: PHASE,
      identifier: 'A',
      round: 1,
      roundText: 'Round 1',
      wave: 1,
      station: 1,
      onStream: false,
      teamIds: ['11', '22'],
    });
    expect(mapped.entrants.map((e) => e.name)).toEqual(['うえ', 'した']);
  });

  it('配信台の試合は、Station が空で配信ありになる', () => {
    const { set: mapped } = mapFinalSet(raw({ station: null, stream: { streamName: 'main' } }), 'g', PHASE)!;
    expect(mapped).toMatchObject({ station: null, wave: null, onStream: true });
  });

  it('チームが決まっていない枠は空にする', () => {
    const { set: mapped } = mapFinalSet(raw({ slots: [{ slotIndex: 0, entrant: null }, { slotIndex: 1, entrant: null }] }), 'g', PHASE)!;
    expect(mapped.teamIds).toEqual([null, null]);
    expect(isReady(mapped)).toBe(false);
  });

  it('識別子やラウンドのない試合は読み飛ばす', () => {
    expect(mapFinalSet(raw({ identifier: null }), 'g', PHASE)).toBeNull();
    expect(mapFinalSet(raw({ round: null }), 'g', PHASE)).toBeNull();
  });
});

describe('finalsGroups', () => {
  const sets = [
    set('Q', 1, 101),
    set('A', 1, 101),
    set('B', 1, 102),
    set('R', 1, 201),
    set('L', 1, null, { onStream: true }),
    set('AG', 2, 1),
    set('AU', 2, 1),
    set('AH', 2, 2),
    set('BE', 4, 3, { roundText: 'Quarter-Final' }),
    set('BK', 6, null, { roundText: 'Final', onStream: true }),
  ];
  const groups = finalsGroups(sets);

  it('1 回戦は WAVE ごとに、2 回戦以降はラウンドごとにまとめる', () => {
    expect(groups.map((g) => [g.id, g.name])).toEqual([
      ['9:r1w1', '決勝トーナメント 1回戦 WAVE 1'],
      ['9:r1w2', '決勝トーナメント 1回戦 WAVE 2'],
      ['9:r2w0', '決勝トーナメント 2回戦'],
      ['9:r4w0', '決勝トーナメント 準々決勝'],
    ]);
  });

  it('Station のない試合だけのラウンドは、まとまりを作らない', () => {
    expect(groups.some((g) => g.round === 6)).toBe(false);
  });

  it('同じ Station の 2 試合は、表の上側を先にする', () => {
    expect(setsAtStation(groups[0], 1).map((s) => s.identifier)).toEqual(['A', 'Q']);
    expect(setsAtStation(groups[2], 1).map((s) => s.identifier)).toEqual(['AG', 'AU']);
    expect(setsAtStation(groups[0], 3)).toEqual([]);
  });

  it('配信台の試合と、配信設備のない Station の試合を分けて挙げる', () => {
    const extras = roundExtras(sets, groups[0], [1, 3, 5], {}, []);
    expect(extras.onStream.map((s) => s.identifier)).toEqual(['L']);
    expect(extras.notStreamed.map((s) => s.identifier)).toEqual(['B']);
    expect(extras.unassigned).toEqual([]);
  });
});

describe('トーナメントのフェーズが 2 つある大会', () => {
  const upper = { id: '20', name: '上位トーナメント', order: 2 };
  const lower = { id: '10', name: '下位トーナメント', order: 3 };
  const sets = [
    set('A', 1, 1, { phase: lower, key: 'finals:l:A' }),
    set('B', 1, null, { phase: lower, key: 'finals:l:B', onStream: true }),
    set('A', 1, 1, { phase: upper, key: 'finals:u:A' }),
    set('B', 2, 1, { phase: upper, key: 'finals:u:B' }),
  ];
  const groups = finalsGroups(sets);

  it('同じラウンドでもフェーズごとに分け、フェーズの順に、フェーズの名前で並べる', () => {
    expect(groups.map((g) => [g.id, g.name])).toEqual([
      ['20:r1w0', '上位トーナメント 1回戦'],
      ['20:r2w0', '上位トーナメント 2回戦'],
      ['10:r1w0', '下位トーナメント 1回戦'],
    ]);
    expect(setsAtStation(groups[0], 1).map((s) => s.key)).toEqual(['finals:u:A']);
  });

  it('選択肢と、映らない試合の一覧に、別のフェーズの試合を混ぜない', () => {
    expect(roundSets(sets, groups[0]).map((s) => s.key)).toEqual(['finals:u:A']);
    expect(roundExtras(sets, groups[0], [1], {}, []).onStream).toEqual([]);
    expect(roundExtras(sets, groups[2], [1], {}, []).onStream.map((s) => s.key)).toEqual(['finals:l:B']);
  });
});

describe('carryOverFinals', () => {
  const previous = makeTournament([makeBlock('b1', 4), makeBlock('b2', 4)]);
  const finalist = { ...previous.teams['b1-1'], id: '決勝だけの対戦相手' };
  previous.teams[finalist.id] = finalist;
  const sets = [set('A', 1, 1, { teamIds: ['b1-1', finalist.id] }), set('B', 2, 1, { teamIds: [null, null] })];

  it('同じ大会を取得し直したときは、前回の決勝の試合と、そこに出るチームを残す', () => {
    const next = makeTournament([makeBlock('b1', 4)]);
    next.teams['b1-1'].startggName = '新しい名前';
    const kept = carryOverFinals({ tournament: previous, sets }, next);
    expect(kept.sets).toEqual(sets);
    expect(kept.tournament.teams[finalist.id]).toEqual(finalist);
    expect(kept.tournament.teams['b1-1'].startggName).toBe('新しい名前');
    expect(kept.tournament.teams['b2-1']).toBeUndefined();
  });

  it('別の大会に変わったときは、前の大会の決勝を残さない', () => {
    const next = makeTournament([makeBlock('別の大会', 4)]);
    expect(carryOverFinals({ tournament: previous, sets }, next)).toEqual({ tournament: next, sets: [] });
  });
});

describe('表示と判定', () => {
  it('ラウンドの名前を日本語にする', () => {
    expect(finalsLabel({ roundText: 'Round 3' })).toBe('決勝トーナメント 3回戦');
    expect(finalsLabel({ roundText: 'Semi-Final' })).toBe('決勝トーナメント 準決勝');
    expect(finalsLabel({ roundText: 'Final' })).toBe('決勝トーナメント 決勝');
  });

  it('決勝の次のラウンドとして返る 3 位決定戦を、回戦の名前にしない', () => {
    expect(finalsLabel({ roundText: '3rd Place Tiebreak' })).toBe('決勝トーナメント 3位決定戦');
    expect(finalsLabel({ roundText: 'Third Place Match' })).toBe('決勝トーナメント 3位決定戦');
  });

  it('知らないラウンド名は、回戦に直さず start.gg の文言のまま出す', () => {
    expect(finalsLabel({ roundText: '5th Place Tiebreak' })).toBe('決勝トーナメント 5th Place Tiebreak');
  });

  it('識別子は A〜Z のあとに AA〜 が続く順に並べる', () => {
    expect(['AA', 'B', 'Z', 'A', 'AF'].sort(compareIdentifiers)).toEqual(['A', 'B', 'Z', 'AA', 'AF']);
  });

  it('決勝トーナメントのカードを見分ける', () => {
    expect(isFinalsKey('finals:g:A')).toBe(true);
    expect(isFinalsKey('123:E')).toBe(false);
    expect(isFinalsKey(null)).toBe(false);
  });
});

describe('試合の選び直し', () => {
  const sets = [
    set('A', 1, 101),
    set('Q', 1, 101),
    set('B', 1, 102),
    set('C', 1, 103),
    set('R', 1, 201),
    set('L', 1, null, { onStream: true }),
    set('AG', 2, 1),
  ];
  const [wave1] = finalsGroups(sets);
  const ids = (station: number, overrides = {}) => effectiveSets(wave1, station, sets, overrides).map((s) => s.identifier);
  const key = (identifier: string) => `finals:g:${identifier}`;
  const change = (overrides: Parameters<typeof setFinalsSlot>[0], station: number, slot: number, identifier: string | null) =>
    setFinalsSlot(overrides, wave1, sets, { station, slot, setKey: identifier ? key(identifier) : null });

  it('選び直していない Station は、start.gg の割り振りに従う', () => {
    expect(ids(1)).toEqual(['A', 'Q']);
    expect(ids(3)).toEqual(['C']);
    expect(ids(5)).toEqual([]);
  });

  it('選択肢は同じラウンドの全試合で、別の WAVE や配信台の試合も含む', () => {
    expect(roundSets(sets, wave1).map((s) => s.identifier)).toEqual(['A', 'B', 'C', 'L', 'Q', 'R']);
  });

  it('1 試合目を別の試合に替える', () => {
    const overrides = change({}, 3, 0, 'B');
    expect(ids(3, overrides)).toEqual(['B']);
    expect(ids(1, overrides)).toEqual(['A', 'Q']);
  });

  it('試合のない Station に、配信台や別の WAVE の試合を入れる', () => {
    let overrides = change({}, 5, 0, 'L');
    overrides = change(overrides, 5, 1, 'R');
    expect(ids(5, overrides)).toEqual(['L', 'R']);
  });

  it('ほかの Station に入っている試合も選べて、元の Station にも残る', () => {
    const overrides = change({}, 3, 0, 'Q');
    expect(ids(3, overrides)).toEqual(['Q']);
    expect(ids(1, overrides)).toEqual(['A', 'Q']);
  });

  it('同じ Station の 1 試合目と 2 試合目を入れ替えられる', () => {
    const overrides = change({}, 1, 0, 'Q');
    expect(ids(1, overrides)).toEqual(['Q', 'A']);
  });

  it('試合を外せる', () => {
    expect(ids(1, change({}, 1, 0, null))).toEqual(['Q']);
    expect(ids(1, change({}, 1, 1, null))).toEqual(['A']);
    expect(ids(3, change({}, 3, 0, null))).toEqual([]);
  });

  it('1 つの Station に入るのは 2 試合まで', () => {
    const overrides = change({}, 1, 1, 'C');
    expect(ids(1, overrides)).toEqual(['A', 'C']);
    expect(ids(3, overrides)).toEqual(['C']);
  });

  it('取得し直してなくなった試合は、選び直しから落とす', () => {
    const overrides = change({}, 5, 0, 'L');
    const without = sets.filter((s) => s.identifier !== 'L');
    expect(effectiveSets(wave1, 5, without, overrides)).toEqual([]);
  });

  it('別の大会での選び直しは、同じラウンドでも使わない', () => {
    const overrides = change({}, 1, 0, 'B');
    const next = sets.map((s) => ({ ...s, phase: { ...PHASE, id: '10' } }));
    expect(effectiveSets(finalsGroups(next)[0], 1, next, overrides).map((s) => s.identifier)).toEqual(['A', 'Q']);
  });

  describe('映らない試合の一覧', () => {
    const all = [...sets, set('M', 1, null)];
    const extras = (overrides = {}, waves: FinalsWave[] = []) =>
      Object.fromEntries(Object.entries(roundExtras(all, wave1, [1, 3, 5], overrides, waves)).map(([name, list]) => [name, list.map((s) => s.identifier)]));

    it('選び直していなければ、start.gg の割り振りどおりに分ける', () => {
      expect(extras()).toEqual({ onStream: ['L'], unassigned: ['M'], notStreamed: ['B'], displaced: [] });
    });

    it('選び直して映ることになった試合は、どの一覧からも外す', () => {
      let overrides = change({}, 5, 0, 'L');
      overrides = change(overrides, 5, 1, 'B');
      overrides = setFinalsSlot(overrides, wave1, all, { station: 3, slot: 1, setKey: key('M') });
      expect(extras(overrides)).toEqual({ onStream: [], unassigned: [], notStreamed: [], displaced: [] });
    });

    it('選び直しで外れて映らなくなった試合を挙げる', () => {
      expect(extras(change({}, 3, 0, 'B'))).toEqual({ onStream: ['L'], unassigned: ['M'], notStreamed: [], displaced: ['C'] });
    });

    it('同じラウンドの別の WAVE で映る試合は、映らない試合に数えない', () => {
      const [, wave2] = finalsGroups(all);
      const overrides = setFinalsSlot(change({}, 3, 0, null), wave2, all, { station: 3, slot: 0, setKey: key('C') });
      expect(extras(overrides).displaced).toEqual([]);
    });

    it('追加した WAVE で映る試合は、どの一覧からも外す', () => {
      const overrides = change({}, 3, 0, null);
      expect(extras(overrides)).toEqual({ onStream: ['L'], unassigned: ['M'], notStreamed: ['B'], displaced: ['C'] });
      let waves = addFinalsWave([], 'x');
      for (const [station, slot, identifier] of [[1, 0, 'L'], [1, 1, 'M'], [3, 0, 'B'], [3, 1, 'C']] as const) {
        waves = setFinalsWaveSlot(waves, 'x', all, { station, slot, setKey: key(identifier) });
      }
      expect(extras(overrides, waves)).toEqual({ onStream: [], unassigned: [], notStreamed: [], displaced: [] });
    });

    it('追加した WAVE に入っていても、配信設備のない Station の割り当てなら映らない', () => {
      const waves = setFinalsWaveSlot(addFinalsWave([], 'x'), 'x', all, { station: 7, slot: 0, setKey: key('L') });
      expect(extras({}, waves).onStream).toEqual(['L']);
    });
  });

  it('start.gg の割り振りに戻せる', () => {
    const overrides = { ...change({}, 3, 0, 'B'), '9:r2w0': { '1': [] } };
    const reset = resetFinalsGroup(overrides, wave1.id);
    expect(ids(3, reset)).toEqual(['C']);
    expect(reset).toEqual({ '9:r2w0': { '1': [] } });
  });
});
