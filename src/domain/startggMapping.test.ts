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
    const { block, teams, cardSource } = mapGroup(group({ sets: { nodes: FOUR_TEAM_SETS } }));
    expect(cardSource).toBe('sets');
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
    const { block, cardSource } = mapGroup(group({ sets: { nodes: [] } }));
    expect(cardSource).toBe('seeds');
    expect(block.cards.map((c) => c.key)).toEqual(['555:A', '555:B', '555:C', '555:D', '555:E', '555:F']);
    expect(block.cards.filter((c) => c.streamed).map((c) => c.identifier)).toEqual(['A', 'C', 'E']);
  });

  it('枠が埋まっていない試合が混じるブロックも、シードから組み立てる', () => {
    const broken = [...FOUR_TEAM_SETS.slice(0, 5), { identifier: 'E', round: 3, slots: [{ slotIndex: 0, seed: null }] }];
    expect(mapGroup(group({ sets: { nodes: broken } })).cardSource).toBe('seeds');
  });

  it('3 チームのブロックは 3 試合すべてが配信カードになる', () => {
    const sets = { nodes: [set('A', 1, 2, 3), set('B', 2, 1, 3), set('C', 3, 1, 2)] };
    const { block, cardSource } = mapGroup(group({ seeds: seeds(3), sets }));
    expect(cardSource).toBe('sets');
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

  it('5 チームのブロックも start.gg の 10 試合からカードを作り、各ラウンドの先頭を配信カードにする', () => {
    const pairs = [[2, 5], [3, 4], [1, 5], [2, 3], [1, 4], [5, 3], [1, 3], [4, 2], [1, 2], [4, 5]];
    const nodes = pairs.map(([upper, lower], i) => set('ABCDEFGHIJ'[i], Math.floor(i / 2) + 1, upper, lower));
    const { block, cardSource } = mapGroup(group({ seeds: seeds(5), sets: { nodes } }));
    expect(cardSource).toBe('sets');
    expect(block.cards).toHaveLength(10);
    expect(block.cards.filter((c) => c.streamed).map((c) => c.identifier)).toEqual(['A', 'C', 'E', 'G', 'I']);
  });

  it('27 試合目から 2 文字になる識別子も、start.gg と同じ順に並べる', () => {
    const pairs = Array.from({ length: 8 }, (_, i) => i + 1).flatMap((a) => Array.from({ length: 8 - a }, (_, i) => [a, a + i + 1]));
    const identifierOf = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(39 + i)}`);
    const nodes = pairs.map(([upper, lower], i) => set(identifierOf(i), Math.floor(i / 4) + 1, upper, lower));
    const { block } = mapGroup(group({ seeds: seeds(8), sets: { nodes } }));
    expect(block.cards.slice(-4).map((c) => [c.identifier, c.streamed])).toEqual([['Y', true], ['Z', false], ['AA', false], ['AB', false]]);
  });

  it('2 チームのブロックは 1 試合だけのカードになる', () => {
    const { block, cardSource } = mapGroup(group({ seeds: seeds(2), sets: { nodes: [set('A', 1, 1, 2)] } }));
    expect(cardSource).toBe('sets');
    expect(block.cards.map((c) => c.teamIds)).toEqual([['101', '102']]);
  });

  it('試合が取れず、シードからも組み立てられないブロックは、カードなしと分かる', () => {
    expect(mapGroup(group({ seeds: seeds(5), sets: null }))).toMatchObject({ cardSource: 'none', block: { cards: [] } });
    expect(mapGroup(group({ seeds: seeds(0), sets: { nodes: [] } }))).toMatchObject({ cardSource: 'none', block: { cards: [] } });
  });

  it('控えを含めて 5 人以上が登録されていても、選手は先頭の 4 人にし、対応づけには全員を残す', () => {
    const many = seeds(4);
    many.nodes[0].entrant.participants.push({ gamerTag: '控え' });
    const [first] = mapGroup(group({ seeds: many })).teams;
    expect(first.players).toEqual(['選手1-1', '選手1-2', '選手1-3', '選手1-4']);
    expect(first.startggPlayers).toEqual([...first.players, '控え']);
  });

  it('一覧が null で返っても、空として読む', () => {
    expect(mapGroup(group({ sets: { nodes: null } })).cardSource).toBe('seeds');
    expect(mapGroup(group({ seeds: { nodes: null } })).block.teamIds).toEqual([]);
    expect(mapGroup(group({ seeds: null })).block.teamIds).toEqual([]);
  });

  it('start.gg の WAVE を引き継ぐ', () => {
    expect(mapGroup(group({ wave: { identifier: 'B' } })).block.wave).toBe('B');
  });
});
