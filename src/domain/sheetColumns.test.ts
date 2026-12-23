import { describe, expect, it } from 'vitest';
import { detectColumns, duplicateNames, rowsToTeams, type SheetRow } from './sheetColumns';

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

describe('detectColumns', () => {
  it('チーム名は完全一致で、選手名は「プレイヤー名」で始まる列を左から 4 つ選ぶ', () => {
    expect(detectColumns(HEADERS)).toEqual({
      team: 'チーム名',
      players: ['プレイヤー名(リーダー)', 'プレイヤー名：Player2', 'プレイヤー名：Player3', 'プレイヤー名：Player4'],
    });
  });

  it('チーム名の列がなければエラーにする', () => {
    expect(() => detectColumns(HEADERS.filter((h) => h !== 'チーム名'))).toThrow('チーム名');
  });

  it('選手名の列が 4 つに足りなければエラーにする', () => {
    expect(() => detectColumns(HEADERS.slice(0, 7))).toThrow('3 つ見つかりました');
  });
});

describe('rowsToTeams', () => {
  const columns = detectColumns(HEADERS);
  const players = { 'プレイヤー名(リーダー)': 'a', 'プレイヤー名：Player2': 'b', 'プレイヤー名：Player3': 'c', 'プレイヤー名：Player4': ' d' };

  it('チーム名が空の行を読み飛ばし、前後の空白を除く', () => {
    const rows: SheetRow[] = [
      { row: 2, values: { チーム名: ' あか ', ...players } },
      { row: 3, values: { チーム名: '', タイムスタンプ: '注記だけの行' } },
    ];
    expect(rowsToTeams(rows, columns)).toEqual([{ row: 2, name: 'あか', players: ['a', 'b', 'c', 'd'] }]);
  });

  it('シートの行番号を、読み飛ばした行があっても保つ', () => {
    const rows: SheetRow[] = [
      { row: 2, values: { チーム名: 'あか', ...players } },
      { row: 3, values: { チーム名: '' } },
      { row: 4, values: { チーム名: 'あお', ...players } },
    ];
    expect(rowsToTeams(rows, columns).map((t) => t.row)).toEqual([2, 4]);
  });

  it('同じチーム名の行を、行番号と一緒に挙げる', () => {
    const teams = rowsToTeams(
      [
        { row: 2, values: { チーム名: 'あか', ...players } },
        { row: 5, values: { チーム名: 'あお', ...players } },
        { row: 9, values: { チーム名: 'あか', ...players } },
      ],
      columns,
    );
    expect(duplicateNames(teams)).toEqual([{ name: 'あか', rows: [2, 9] }]);
  });
});
