import { describe, expect, it } from 'vitest';
import { mapGroup, rawGroupSchema, type RawGroup } from './startggMapping';

function seeds(count: number) {
  return {
    nodes: Array.from({ length: count }, (_, i) => ({
      groupSeedNum: i + 1,
      entrant: {
        id: 100 + i + 1,
        name: `チーム${i + 1}`,
        participants: [1, 2, 3, 4].map((n) => ({ gamerTag: `選手${i + 1}-${n}` })),
      },
    })),
  };
}

function set(identifier: string, round: number, upper: number, lower: number) {
  return {
    identifier,
    round,
    slots: [
      { slotIndex: 1, seed: { groupSeedNum: lower } },
      { slotIndex: 0, seed: { groupSeedNum: upper } },
    ],
  };
}

function group(overrides: Record<string, unknown>): RawGroup {
  return rawGroupSchema.parse({ id: 555, displayIdentifier: '7', wave: null, seeds: seeds(4), sets: null, ...overrides });
}

const FOUR_TEAM_SETS = [
  set('F', 3, 3, 4),
  set('A', 1, 1, 4),
  set('B', 1, 2, 3),
  set('C', 2, 1, 3),
  set('D', 2, 4, 2),
  set('E', 3, 1, 2),
];

describe('mapGroup', () => {
  it('start.gg の試合からカードを作り、各ラウンドの先頭を配信カードにする', () => {
    const { block, teams, cardsFromSets } = mapGroup(group({ sets: { nodes: FOUR_TEAM_SETS } }));
    expect(cardsFromSets).toBe(true);
    expect(block).toMatchObject({ id: '555', name: '7', wave: null, teamIds: ['101', '102', '103', '104'] });
    expect(block.cards.map((c) => [c.key, c.round, ...c.teamIds, c.streamed])).toEqual([
      ['555:A', 1, '101', '104', true],
      ['555:B', 1, '102', '103', false],
      ['555:C', 2, '101', '103', true],
      ['555:D', 2, '104', '102', false],
      ['555:E', 3, '101', '102', true],
      ['555:F', 3, '103', '104', false],
    ]);
    expect(teams[0]).toMatchObject({ id: '101', name: 'チーム1', players: ['選手1-1', '選手1-2', '選手1-3', '選手1-4'] });
  });

  it('試合が取れないブロックは、シードからカードを組み立てる', () => {
    const { block, cardsFromSets } = mapGroup(group({ sets: { nodes: [] } }));
    expect(cardsFromSets).toBe(false);
    expect(block.cards.map((c) => c.key)).toEqual(['555:A', '555:B', '555:C', '555:D', '555:E', '555:F']);
    expect(block.cards.filter((c) => c.streamed).map((c) => c.identifier)).toEqual(['A', 'C', 'E']);
  });

  it('枠が埋まっていない試合が混じるブロックも、シードから組み立てる', () => {
    const broken = [...FOUR_TEAM_SETS.slice(0, 5), { identifier: 'E', round: 3, slots: [{ slotIndex: 0, seed: null }] }];
    expect(mapGroup(group({ sets: { nodes: broken } })).cardsFromSets).toBe(false);
  });

  it('3 チームのブロックは 3 試合すべてが配信カードになる', () => {
    const sets = { nodes: [set('A', 1, 2, 3), set('B', 2, 1, 3), set('C', 3, 1, 2)] };
    const { block, cardsFromSets } = mapGroup(group({ seeds: seeds(3), sets }));
    expect(cardsFromSets).toBe(true);
    expect(block.cards.map((c) => [c.identifier, ...c.teamIds, c.streamed])).toEqual([
      ['A', '102', '103', true],
      ['B', '101', '103', true],
      ['C', '101', '102', true],
    ]);
  });

  it('シードの順に並べ、エントリーのない枠は除く', () => {
    const shuffled = seeds(4);
    shuffled.nodes.reverse();
    const withEmpty = { nodes: [...shuffled.nodes, { groupSeedNum: 5, entrant: null }] };
    expect(mapGroup(group({ seeds: withEmpty })).block.teamIds).toEqual(['101', '102', '103', '104']);
  });

  it('start.gg の wave を引き継ぐ', () => {
    expect(mapGroup(group({ wave: { identifier: 'B' } })).block.wave).toBe('B');
  });
});
