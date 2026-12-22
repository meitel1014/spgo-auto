import { describe, expect, it } from 'vitest';
import type { TableState } from '../schemas';
import type { TableCommand } from './commands';
import {
  applyCommand,
  applyDetection,
  assignBlock,
  emptyTable,
  reevaluate,
  tick,
  type CommandContext,
} from './tableState';
import { makeBlock, makeSettings, makeTournament } from './testFixtures';
import { resolveTableView } from './view';

const block = makeBlock('b', 4);
const other = makeBlock('x', 3);
const tournament = makeTournament([block, other]);

function context(overrides: Partial<CommandContext> = {}): CommandContext {
  return { tournament, settings: makeSettings(), now: 1_000_000, ...overrides };
}

function run(table: TableState, command: TableCommand, ctx = context()): TableState {
  const result = applyCommand(table, command, ctx);
  if (!result.ok) throw new Error(result.error);
  return result.table;
}

function assigned(): TableState {
  return assignBlock(emptyTable(), block, makeSettings());
}

function score(table: TableState): [number, number] | null {
  const view = resolveTableView(table, tournament, 2);
  return view ? [view.alpha.wins, view.bravo.wins] : null;
}

function names(table: TableState): [string, string] | null {
  const view = resolveTableView(table, tournament, 2);
  return view ? [view.alpha.team.id, view.bravo.team.id] : null;
}

const alphaWin: TableCommand = { type: 'adjustWin', side: 'alpha', delta: 1 };
const alphaLose: TableCommand = { type: 'adjustWin', side: 'alpha', delta: -1 };
const bravoWin: TableCommand = { type: 'adjustWin', side: 'bravo', delta: 1 };

describe('ブロックの割り当て', () => {
  it('最初の配信カードを表示し、上の枠をアルファにする', () => {
    const table = assigned();
    expect(table.current).toBe('b:E');
    expect(names(table)).toEqual(['b-1', 'b-2']);
    expect(score(table)).toEqual([0, 0]);
  });

  it('別のブロックに切り替えて戻っても、スコアが残る', () => {
    let table = run(assigned(), alphaWin);
    table = run(table, { type: 'selectBlock', blockId: 'x' });
    expect(table.current).toBe('x:C');
    table = run(table, { type: 'selectBlock', blockId: 'b' });
    expect(score(table)).toEqual([1, 0]);
  });
});

describe('再取得でカードのチームが変わったとき', () => {
  const withTeams = (teamIds: [string, string]) => ({
    ...block,
    cards: block.cards.map((card) => (card.key === 'b:E' ? { ...card, teamIds } : card)),
  });

  it('ブロックを割り当て直すと、前のチームのスコアを持ち越さない', () => {
    const table = assignBlock(run(assigned(), alphaWin), withTeams(['b-1', 'b-3']), makeSettings());
    expect(names(table)).toEqual(['b-1', 'b-3']);
    expect(score(table)).toEqual([0, 0]);
  });

  it('カードを選び直しても、前のチームのスコアを持ち越さない', () => {
    const reseeded = makeTournament([withTeams(['b-1', 'b-3']), other]);
    let table = run(run(assigned(), alphaWin), { type: 'step', direction: 'next' });
    table = run(table, { type: 'selectCard', cardKey: 'b:E' }, context({ tournament: reseeded }));
    expect(names(table)).toEqual(['b-1', 'b-3']);
    expect(score(table)).toEqual([0, 0]);
  });

  it('枠の上下が入れ替わっただけなら、表示とスコアを残す', () => {
    const table = assignBlock(run(assigned(), alphaWin), withTeams(['b-2', 'b-1']), makeSettings());
    expect(names(table)).toEqual(['b-1', 'b-2']);
    expect(score(table)).toEqual([1, 0]);
  });
});

describe('勝利数の増減', () => {
  it('先取数に達したら決着し、保持時間のあと次のカードへ進む', () => {
    let table = run(assigned(), alphaWin);
    expect(table.advanceAt).toBeNull();
    table = run(table, alphaWin);
    expect(table.advanceAt).toBe(1_000_000 + 60_000);
    expect(tick(table, 1_000_000 + 59_999)).toBeNull();
    const advanced = tick(table, 1_000_000 + 60_000)!;
    expect(advanced.current).toBe('b:C');
    expect(advanced.advanceAt).toBeNull();
  });

  it('保持中に −1 で決着が取り消されたら、自動進行も取り消す', () => {
    let table = run(run(assigned(), alphaWin), alphaWin);
    table = run(table, alphaLose);
    expect(table.advanceAt).toBeNull();
    expect(score(table)).toEqual([1, 0]);
  });

  it('先取数を超える加算と 0 未満への減算は受け付けない', () => {
    const decided = run(run(assigned(), alphaWin), alphaWin);
    expect(applyCommand(decided, alphaWin, context()).ok).toBe(false);
    expect(applyCommand(assigned(), alphaLose, context()).ok).toBe(false);
  });

  it('BO5 では 3 勝で決着する', () => {
    const ctx = context({ settings: makeSettings({ bestOf: 5 }) });
    let table = run(run(assigned(), alphaWin, ctx), alphaWin, ctx);
    expect(table.advanceAt).toBeNull();
    table = run(table, alphaWin, ctx);
    expect(table.advanceAt).not.toBeNull();
  });

  it('カードがない卓では受け付けない', () => {
    expect(applyCommand(emptyTable(), alphaWin, context()).ok).toBe(false);
  });
});

describe('前の試合へ・次の試合へ', () => {
  it('誤って進んだあとに戻ると、元のスコアが復元される', () => {
    let table = run(run(assigned(), alphaWin), alphaWin);
    table = tick(table, 2_000_000)!;
    expect(score(table)).toEqual([0, 0]);
    table = run(table, { type: 'step', direction: 'prev' });
    expect(table.current).toBe('b:E');
    expect(score(table)).toEqual([2, 0]);
    expect(table.advanceAt).toBeNull();
    table = run(table, alphaLose);
    expect(score(table)).toEqual([1, 0]);
  });

  it('最後のカードの次は空表示になり、戻ると最後のカードが出る', () => {
    let table = assigned();
    for (let i = 0; i < 3; i++) table = run(table, { type: 'step', direction: 'next' });
    expect(table.current).toBeNull();
    expect(resolveTableView(table, tournament, 2)).toBeNull();
    expect(applyCommand(table, { type: 'step', direction: 'next' }, context()).ok).toBe(false);
    table = run(table, { type: 'step', direction: 'prev' });
    expect(table.current).toBe('b:A');
  });

  it('最初のカードより前には戻れない', () => {
    expect(applyCommand(assigned(), { type: 'step', direction: 'prev' }, context()).ok).toBe(false);
  });
});

describe('アルファ・ブラボーの入れ替え', () => {
  it('チームと勝利数が一緒に反対側へ移り、以降の加算先も変わる', () => {
    let table = run(assigned(), alphaWin);
    table = run(table, { type: 'swap' });
    expect(names(table)).toEqual(['b-2', 'b-1']);
    expect(score(table)).toEqual([0, 1]);
    table = run(table, alphaWin);
    expect(score(table)).toEqual([1, 1]);
  });

  it('入れ替えはそのカード限りで、次のカードは上の枠がアルファに戻る', () => {
    let table = run(assigned(), { type: 'swap' });
    table = run(table, { type: 'step', direction: 'next' });
    expect(names(table)).toEqual(['b-1', 'b-3']);
  });
});

describe('カードの変更', () => {
  it('同じラウンドのもう一方のカードに切り替えても、次の試合は配信順の続きになる', () => {
    let table = run(assigned(), { type: 'selectCard', cardKey: 'b:F' });
    expect(names(table)).toEqual(['b-3', 'b-4']);
    table = run(table, { type: 'step', direction: 'next' });
    expect(table.current).toBe('b:C');
  });

  it('配信カードを選ぶと、その位置から続きが進む', () => {
    let table = run(assigned(), { type: 'selectCard', cardKey: 'b:A' });
    table = run(table, { type: 'step', direction: 'prev' });
    expect(table.current).toBe('b:C');
  });

  it('全チームから 2 チームを自由に選べる', () => {
    const table = run(assigned(), { type: 'selectCustom', teamIds: ['b-4', 'x-1'] });
    expect(names(table)).toEqual(['b-4', 'x-1']);
    expect(resolveTableView(table, tournament, 2)?.blockName).toBeNull();
  });

  it('同じチーム同士や存在しないチームは選べない', () => {
    expect(applyCommand(assigned(), { type: 'selectCustom', teamIds: ['b-1', 'b-1'] }, context()).ok).toBe(false);
    expect(applyCommand(assigned(), { type: 'selectCustom', teamIds: ['b-1', 'nobody'] }, context()).ok).toBe(false);
  });

  it('カードを変えると自動進行の待ちを取り消す', () => {
    let table = run(run(assigned(), bravoWin), bravoWin);
    expect(table.advanceAt).not.toBeNull();
    table = run(table, { type: 'selectCard', cardKey: 'b:C' });
    expect(table.advanceAt).toBeNull();
  });
});

describe('勝敗の検出', () => {
  const at = (seconds: number) => context({ now: 1_000_000 + seconds * 1000 });

  function detect(table: TableState, side: 'alpha' | 'bravo', seconds: number): TableState {
    const result = applyDetection(table, side, at(seconds));
    if (!result.accepted) throw new Error(result.message);
    return result.table;
  }

  it('検出した側のチームに 1 勝を加える', () => {
    const table = detect(assigned(), 'bravo', 0);
    expect(score(table)).toEqual([0, 1]);
    expect(table.lastDetectionAt).toBe(1_000_000);
  });

  it('直前に反映した検出から無視秒数以内の検出は無視する', () => {
    const table = detect(assigned(), 'alpha', 0);
    const duplicate = applyDetection(table, 'alpha', at(119));
    expect(duplicate).toMatchObject({ accepted: false, reason: 'cooldown' });
    expect(score(detect(table, 'bravo', 120))).toEqual([1, 1]);
  });

  it('無視された検出は、無視秒数の起点にならない', () => {
    let table = detect(assigned(), 'alpha', 0);
    expect(applyDetection(table, 'alpha', at(100)).accepted).toBe(false);
    table = detect(table, 'alpha', 120);
    expect(score(table)).toEqual([2, 0]);
  });

  it('手動の加算は、無視秒数の起点にならない', () => {
    const table = run(assigned(), alphaWin);
    expect(score(detect(table, 'alpha', 1))).toEqual([2, 0]);
  });

  it('カードがない卓への検出は無視する', () => {
    expect(applyDetection(emptyTable(), 'alpha', at(0))).toMatchObject({ accepted: false, reason: 'no_card' });
  });

  it('決着済みのカードへの検出は無視する', () => {
    const table = detect(detect(assigned(), 'alpha', 0), 'alpha', 120);
    expect(table.advanceAt).toBe(1_000_000 + 120_000 + 60_000);
    expect(applyDetection(table, 'bravo', at(300))).toMatchObject({ accepted: false, reason: 'decided' });
  });

  it('次のカードへ進んだ直後に届いた再検出は、無視秒数で防ぐ', () => {
    let table = detect(detect(assigned(), 'alpha', 0), 'alpha', 130);
    table = tick(table, 1_000_000 + 190_000)!;
    expect(table.current).toBe('b:C');
    expect(applyDetection(table, 'alpha', at(195))).toMatchObject({ accepted: false, reason: 'cooldown' });
    expect(score(table)).toEqual([0, 0]);
  });

  it('入れ替え後は、検出した側にいるチームに加える', () => {
    let table = run(assigned(), { type: 'swap' });
    table = detect(table, 'alpha', 0);
    expect(names(table)).toEqual(['b-2', 'b-1']);
    expect(score(table)).toEqual([1, 0]);
  });
});

describe('先取数の変更', () => {
  const bo5 = context({ settings: makeSettings({ bestOf: 5 }) });

  it('BO5 から BO3 に変えると、2 勝のカードは決着して自動進行を待つ', () => {
    const table = run(run(assigned(), alphaWin, bo5), alphaWin, bo5);
    expect(table.advanceAt).toBeNull();
    expect(reevaluate(table, context())?.advanceAt).toBe(1_000_000 + 60_000);
  });

  it('BO3 から BO5 に変えると、2 勝で待っていた自動進行を取り消す', () => {
    const table = run(run(assigned(), alphaWin), alphaWin);
    expect(reevaluate(table, bo5)?.advanceAt).toBeNull();
  });

  it('決着の有無が変わらない卓は、そのままにする', () => {
    expect(reevaluate(run(assigned(), alphaWin), bo5)).toBeNull();
    expect(reevaluate(emptyTable(), bo5)).toBeNull();
  });
});
