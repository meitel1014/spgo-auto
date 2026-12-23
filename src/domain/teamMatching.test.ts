import { describe, expect, it } from 'vitest';
import type { SheetTeam } from '../schemas';
import { makeBlock, makeTournament } from './testFixtures';
import { applySheet, matchTeams, normalizeName, stripDecorations } from './teamMatching';

function team(id: string, name: string, players: string[] = []) {
  return { id, startggName: name, startggPlayers: players };
}

function sheets(...teams: [string, string[]?][]): SheetTeam[] {
  return teams.map(([name, players = []], i) => ({ row: i + 2, name, players }));
}

describe('名前の正規化', () => {
  it('全角と半角、前後と連続の空白、大文字小文字の違いを吸収する', () => {
    expect(normalizeName('  ＡＢＣ　　チーム ')).toBe('abc チーム');
  });

  it('末尾の括弧書き、末尾の -数字、記号を除く', () => {
    expect(stripDecorations('でんでん(東大)')).toBe('でんでん');
    expect(stripDecorations('白藍（しらあい）')).toBe('白藍');
    expect(stripDecorations('マグロ出汁ポテト-1')).toBe('マグロ出汁ポテト');
    expect(stripDecorations('KO～ノックアウト〜')).toBe('koノックアウト');
    expect(stripDecorations('とりあえず、エナスタで。')).toBe('とりあえずエナスタで');
  });

  it('長音記号は残す', () => {
    expect(stripDecorations('チキラー')).toBe('チキラー');
  });
});

describe('matchTeams', () => {
  it('表記ゆれを吸収した完全一致を最優先する', () => {
    const results = matchTeams([team('1', 'Ａチーム')], sheets(['Aチーム(B)'], ['aチーム']), {});
    expect(results['1']).toEqual({ sheetIndex: 1, method: 'exact' });
  });

  it('注記や記号を除いて一致するものを次に対応づける', () => {
    const results = matchTeams(
      [team('1', 'でんでん'), team('2', 'あんこもち-1'), team('3', 'ナワバリやる気ない。')],
      sheets(['ナワバリやる気ない'], ['あんこもち'], ['でんでん(東大)']),
      {},
    );
    expect(results).toEqual({
      '1': { sheetIndex: 2, method: 'normalized' },
      '2': { sheetIndex: 1, method: 'normalized' },
      '3': { sheetIndex: 0, method: 'normalized' },
    });
  });

  it('かなと漢字の違いは、類似度と選手名の重なりで対応づける', () => {
    const results = matchTeams(
      [team('1', 'この後焼肉', ['たろう', 'x', 'y', 'z']), team('2', 'シャイニングゴットブラスター')],
      sheets(['シャイニングゴッドブラスター'], ['このあと焼肉', ['たろう', 'はなこ', 'じろう', 'さぶろう']]),
      {},
    );
    expect(results['1']).toEqual({ sheetIndex: 1, method: 'similar' });
    expect(results['2']).toEqual({ sheetIndex: 0, method: 'similar' });
  });

  it('名前がまったく違っても、選手が 3 人以上一致すれば対応づける', () => {
    const players = ['a', 'b', 'c', 'd'];
    const results = matchTeams([team('1', '旧チーム名', players)], sheets(['新しい名前', ['A', 'b', 'c', 'x']]), {});
    expect(results['1']).toEqual({ sheetIndex: 0, method: 'similar' });
  });

  it('似ていないチームは対応づけない', () => {
    const results = matchTeams([team('1', 'まったく別のチーム', ['a'])], sheets(['関係ない名前', ['b']]), {});
    expect(results['1']).toEqual({ sheetIndex: null, method: 'none' });
  });

  it('シートの 1 行を 2 チームに使わない', () => {
    const results = matchTeams([team('1', 'あいうえお'), team('2', 'あいうえおか')], sheets(['あいうえおかき']), {});
    expect(Object.values(results).filter((r) => r.sheetIndex === 0)).toHaveLength(1);
    expect(results['2']).toEqual({ sheetIndex: 0, method: 'similar' });
  });

  it('手動の指定を自動の対応づけより優先する', () => {
    const results = matchTeams([team('1', 'Aチーム'), team('2', 'Bチーム')], sheets(['Aチーム'], ['Bチーム']), {
      '1': 3,
    });
    expect(results['1']).toEqual({ sheetIndex: 1, method: 'manual' });
    expect(results['2']).toEqual({ sheetIndex: null, method: 'none' });
  });

  it('同じチーム名の行が 2 つあっても、行番号で指定したほうを使う', () => {
    const same = sheets(['同じ名前', ['a']], ['別のチーム'], ['同じ名前', ['z']]);
    expect(matchTeams([team('1', '同じ名前')], same, {})['1']).toEqual({ sheetIndex: 0, method: 'exact' });
    expect(matchTeams([team('1', '同じ名前')], same, { '1': 4 })['1']).toEqual({ sheetIndex: 2, method: 'manual' });
  });

  it('手動で「対応なし」にできる', () => {
    const results = matchTeams([team('1', 'Aチーム')], sheets(['Aチーム']), { '1': null });
    expect(results['1']).toEqual({ sheetIndex: null, method: 'manual' });
  });

  it('手動で指定した行がシートからなくなったら、自動の対応づけに戻る', () => {
    const results = matchTeams([team('1', 'Aチーム')], sheets(['Aチーム']), { '1': 99 });
    expect(results['1']).toEqual({ sheetIndex: 0, method: 'exact' });
  });
});

describe('applySheet', () => {
  const tournament = makeTournament([makeBlock('b', 3)]);

  it('対応づいたチームは、チーム名と選手名をシートの内容にする', () => {
    const applied = applySheet(tournament, sheets(['チームb-1(注記)', ['い', 'ろ', 'は', 'に']]), {});
    expect(applied.teams['b-1']).toMatchObject({
      name: 'チームb-1(注記)',
      players: ['い', 'ろ', 'は', 'に'],
      startggName: 'チームb-1',
      match: 'normalized',
    });
  });

  it('対応づかないチームは start.gg の名前とゲーマータグのままにする', () => {
    const applied = applySheet(tournament, [], {});
    expect(applied.teams['b-2']).toMatchObject({ name: 'チームb-2', players: tournament.teams['b-2'].startggPlayers, match: 'none' });
  });

  it('シートを読み直すと、前回の結果ではなく start.gg の名前から対応づけ直す', () => {
    const first = applySheet(tournament, sheets(['チームb-1(注記)']), {});
    const second = applySheet(first, [], {});
    expect(second.teams['b-1']).toMatchObject({ name: 'チームb-1', match: 'none' });
  });
});
