import { describe, expect, it } from 'vitest';
import type { SheetTeam } from '../schemas';
import { duplicateRows, readSheet } from './sheetColumns';

const HEADERS = [
  'タイムスタンプ',
  'チーム名',
  'チーム名の読み方(ひらがな)',
  'プレイヤー名(リーダー)',
  'X(旧Twitter)アカウント：リーダー',
  'プレイヤー名：Player2',
  'プレイヤー名：Player3',
  'プレイヤー名：Player4',
  'チームの意気込み',
];

function row(name: string, players = ['a', 'b', 'c', 'd']): string[] {
  return ['2026/12/01', name, 'よみ', players[0], '@x', players[1], players[2], players[3], '勝つ'];
}

describe('列の見つけ方', () => {
  it('チーム名は完全一致で、選手名は「プレイヤー名」で始まる列を左から 4 つ選ぶ', () => {
    expect(readSheet([HEADERS]).columns).toEqual({
      team: 'チーム名',
      players: ['プレイヤー名(リーダー)', 'プレイヤー名：Player2', 'プレイヤー名：Player3', 'プレイヤー名：Player4'],
    });
  });

  it('チーム名の列がなければエラーにする', () => {
    expect(() => readSheet([HEADERS.filter((h) => h !== 'チーム名')])).toThrow('チーム名');
  });

  it('選手名の列が 4 つに足りなければエラーにする', () => {
    expect(() => readSheet([HEADERS.slice(0, 7)])).toThrow('3 つ見つかりました');
  });

  it('何も書かれていないシートは、チーム名の列がないエラーにする', () => {
    expect(() => readSheet([])).toThrow('チーム名');
  });

  it('使わない列の見出しが重複していても読める', () => {
    const { teams } = readSheet([
      [...HEADERS, '備考', '備考', ''],
      [...row('あか'), 'x', 'y', 'z'],
    ]);
    expect(teams).toEqual([{ row: 2, name: 'あか', players: ['a', 'b', 'c', 'd'] }]);
  });

  it('選手名の見出しが 4 つとも同じでも、列の位置で読み分ける', () => {
    const { teams } = readSheet([
      ['チーム名', 'プレイヤー名', 'プレイヤー名', 'プレイヤー名', 'プレイヤー名'],
      ['あか', 'a', 'b', 'c', 'd'],
    ]);
    expect(teams[0].players).toEqual(['a', 'b', 'c', 'd']);
  });

  it('使う列と同じ見出しの列がほかにもあれば、どちらを使うか決められないのでエラーにする', () => {
    expect(() => readSheet([[...HEADERS, 'チーム名']])).toThrow('見出しが「チーム名」の列が 2 つ以上あります');
    expect(() => readSheet([[...HEADERS, 'プレイヤー名：Player2']])).toThrow('見出しが「プレイヤー名：Player2」の列が 2 つ以上あります');
  });

  it('同じ見出しの 2 列がどちらも左から 4 つに入るときも、エラーにする', () => {
    const headers = ['チーム名', 'プレイヤー名(リーダー)', 'プレイヤー名(リーダー)', 'プレイヤー名：Player2', 'プレイヤー名：Player3', 'プレイヤー名：Player4'];
    expect(() => readSheet([headers])).toThrow('見出しが「プレイヤー名(リーダー)」の列が 2 つ以上あります');
  });

  it('5 つ目以降の選手名の列は、見出しが違えば使わない', () => {
    const { teams } = readSheet([[...HEADERS, 'プレイヤー名：控え'], [...row('あか'), 'e']]);
    expect(teams[0].players).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('行の読み取り', () => {
  it('チーム名が空の行を読み飛ばし、前後の空白を除く', () => {
    const { teams } = readSheet([HEADERS, row(' あか ', ['a', 'b', 'c', ' d']), ['注記だけの行']]);
    expect(teams).toEqual([{ row: 2, name: 'あか', players: ['a', 'b', 'c', 'd'] }]);
  });

  it('シートの行番号を、読み飛ばした行があっても保つ', () => {
    const { teams } = readSheet([HEADERS, row('あか'), [], row('あお')]);
    expect(teams.map((t) => t.row)).toEqual([2, 4]);
  });

  it('右側が空で短くなった行は、足りない選手名を空にする', () => {
    const { teams } = readSheet([HEADERS, ['2026/12/01', 'あか', 'よみ', 'a']]);
    expect(teams[0].players).toEqual(['a', '', '', '']);
  });
});

describe('duplicateRows', () => {
  const team = (rowNumber: number, name: string, leader: string): SheetTeam => ({ row: rowNumber, name, players: [leader] });

  it('同じ値の行を、行番号と一緒に挙げる', () => {
    const teams = [team(2, 'あか', 'a'), team(5, 'あお', 'b'), team(9, 'あか', 'c')];
    expect(duplicateRows(teams, (t) => t.name)).toEqual([{ value: 'あか', rows: [2, 9] }]);
  });

  it('全角と半角の違いは同じ値とみなし、空の値は数えない', () => {
    const teams = [team(2, 'あか', 'Ａｂ'), team(3, 'あお', 'ab'), team(4, 'き', ''), team(5, 'みどり', '')];
    expect(duplicateRows(teams, (t) => t.players[0])).toEqual([{ value: 'Ａｂ', rows: [2, 3] }]);
  });
});
