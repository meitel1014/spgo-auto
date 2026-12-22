import { describe, expect, it } from 'vitest';
import { buildRoundRobinCards, buildSequence } from './roundRobin';
import { makeBlock } from './testFixtures';

describe('buildRoundRobinCards', () => {
  it('4 チームでは A・C・E がシード 1 の試合で配信カードになる', () => {
    const cards = buildRoundRobinCards('b', ['s1', 's2', 's3', 's4']);
    expect(cards.map((c) => [c.identifier, c.round, ...c.teamIds, c.streamed])).toEqual([
      ['A', 1, 's1', 's4', true],
      ['B', 1, 's2', 's3', false],
      ['C', 2, 's1', 's3', true],
      ['D', 2, 's4', 's2', false],
      ['E', 3, 's1', 's2', true],
      ['F', 3, 's3', 's4', false],
    ]);
  });

  it('3 チームでは 3 試合すべてが配信カードになる', () => {
    const cards = buildRoundRobinCards('b', ['s1', 's2', 's3']);
    expect(cards.map((c) => [c.identifier, c.round, ...c.teamIds, c.streamed])).toEqual([
      ['A', 1, 's2', 's3', true],
      ['B', 2, 's1', 's3', true],
      ['C', 3, 's1', 's2', true],
    ]);
  });

  it('3 チームでも 4 チームでもないブロックはカードを作らない', () => {
    expect(buildRoundRobinCards('b', ['s1', 's2'])).toEqual([]);
  });
});

describe('buildSequence', () => {
  it('降順では R3→R2→R1 の配信カードを並べる', () => {
    expect(buildSequence(makeBlock('b', 4), 'descending')).toEqual(['b:E', 'b:C', 'b:A']);
    expect(buildSequence(makeBlock('b', 3), 'descending')).toEqual(['b:C', 'b:B', 'b:A']);
  });

  it('昇順では R1→R2→R3 の配信カードを並べる', () => {
    expect(buildSequence(makeBlock('b', 4), 'ascending')).toEqual(['b:A', 'b:C', 'b:E']);
  });
});
