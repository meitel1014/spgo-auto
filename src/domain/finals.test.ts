import { describe, expect, it } from 'vitest';
import type { FinalSet } from '../schemas';
import {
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

function set(identifier: string, round: number, stationNumber: number | null, extra: Partial<FinalSet> = {}): FinalSet {
  const { wave, station } = parseStationNumber(stationNumber);
  const roundText = extra.roundText ?? `Round ${round}`;
  return {
    key: `finals:g:${identifier}`,
    identifier,
    round,
    roundText,
    wave,
    station,
    onStream: false,
    teamIds: ['x', 'y'],
    ...extra,
  };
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
    const mapped = mapFinalSet(raw({}), 'g')!;
    expect(mapped.set).toEqual({
      key: 'finals:g:A',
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
    const { set: mapped } = mapFinalSet(raw({ station: null, stream: { streamName: 'main' } }), 'g')!;
    expect(mapped).toMatchObject({ station: null, wave: null, onStream: true });
  });

  it('チームが決まっていない枠は空にする', () => {
    const { set: mapped } = mapFinalSet(raw({ slots: [{ slotIndex: 0, entrant: null }, { slotIndex: 1, entrant: null }] }), 'g')!;
    expect(mapped.teamIds).toEqual([null, null]);
    expect(isReady(mapped)).toBe(false);
  });

  it('識別子やラウンドのない試合は読み飛ばす', () => {
    expect(mapFinalSet(raw({ identifier: null }), 'g')).toBeNull();
    expect(mapFinalSet(raw({ round: null }), 'g')).toBeNull();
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
      ['r1w1', '決勝トーナメント 1回戦 WAVE 1'],
      ['r1w2', '決勝トーナメント 1回戦 WAVE 2'],
      ['r2w0', '決勝トーナメント 2回戦'],
      ['r4w0', '決勝トーナメント 準々決勝'],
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
    const extras = roundExtras(sets, groups[0], [1, 3, 5]);
    expect(extras.onStream.map((s) => s.identifier)).toEqual(['L']);
    expect(extras.notStreamed.map((s) => s.identifier)).toEqual(['B']);
    expect(extras.unassigned).toEqual([]);
  });

});

describe('表示と判定', () => {
  it('ラウンドの名前を日本語にする', () => {
    expect(finalsLabel({ round: 3, roundText: 'Round 3' })).toBe('決勝トーナメント 3回戦');
    expect(finalsLabel({ round: 5, roundText: 'Semi-Final' })).toBe('決勝トーナメント 準決勝');
    expect(finalsLabel({ round: 6, roundText: 'Final' })).toBe('決勝トーナメント 決勝');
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
  const stations = [1, 3, 5];
  const ids = (station: number, overrides = {}) => effectiveSets(wave1, station, sets, overrides).map((s) => s.identifier);
  const key = (identifier: string) => `finals:g:${identifier}`;
  const change = (overrides: Parameters<typeof setFinalsSlot>[0], station: number, slot: number, identifier: string | null) =>
    setFinalsSlot(overrides, wave1, sets, stations, { station, slot, setKey: identifier ? key(identifier) : null });

  it('選び直していない Station は、start.gg の割り振りに従う', () => {
    expect(ids(1)).toEqual(['A', 'Q']);
    expect(ids(3)).toEqual(['C']);
    expect(ids(5)).toEqual([]);
  });

  it('選択肢は同じラウンドの全試合で、別の WAVE や配信台の試合も含む', () => {
    expect(roundSets(sets, 1).map((s) => s.identifier)).toEqual(['A', 'B', 'C', 'L', 'Q', 'R']);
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

  it('ほかの Station に入っている試合を選ぶと、元の Station から外す', () => {
    const overrides = change({}, 3, 0, 'Q');
    expect(ids(3, overrides)).toEqual(['Q']);
    expect(ids(1, overrides)).toEqual(['A']);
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
    expect(ids(3, overrides)).toEqual([]);
  });

  it('取得し直してなくなった試合は、選び直しから落とす', () => {
    const overrides = change({}, 5, 0, 'L');
    const without = sets.filter((s) => s.identifier !== 'L');
    expect(effectiveSets(wave1, 5, without, overrides)).toEqual([]);
  });

  it('start.gg の割り振りに戻せる', () => {
    const overrides = { ...change({}, 3, 0, 'B'), r2w0: { '1': [] } };
    const reset = resetFinalsGroup(overrides, wave1.id);
    expect(ids(3, reset)).toEqual(['C']);
    expect(reset).toEqual({ r2w0: { '1': [] } });
  });
});
