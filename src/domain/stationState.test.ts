import { describe, expect, it } from 'vitest';
import type { StationState } from '../schemas';
import type { StationCommand } from './commands';
import {
  applyCommand,
  applyDetection,
  assignBlock,
  assignCards,
  clearBlock,
  describeStart,
  emptyStation,
  reevaluate,
  resetScores,
  tick,
  undecidedAhead,
  winsInOrder,
  type CommandContext,
} from './stationState';
import { makeBlock, makeSettings, makeTournament } from './testFixtures';
import { resolveStationView } from './view';

const block = makeBlock('b', 4);
const other = makeBlock('x', 3);
const tournament = makeTournament([block, other]);

function context(overrides: Partial<CommandContext> = {}): CommandContext {
  return { tournament, settings: makeSettings(), now: 1_000_000, ...overrides };
}

function run(station: StationState, command: StationCommand, ctx = context()): StationState {
  const result = applyCommand(station, command, ctx);
  if (!result.ok) throw new Error(result.error);
  return result.station;
}

function assigned(): StationState {
  return assignBlock(emptyStation(), block, makeSettings());
}

function score(station: StationState): [number, number] | null {
  const view = resolveStationView(station, tournament, 2);
  return view ? [view.alpha.wins, view.bravo.wins] : null;
}

function names(station: StationState): [string, string] | null {
  const view = resolveStationView(station, tournament, 2);
  return view ? [view.alpha.team.id, view.bravo.team.id] : null;
}

const alphaWin: StationCommand = { type: 'adjustWin', side: 'alpha', delta: 1 };
const alphaLose: StationCommand = { type: 'adjustWin', side: 'alpha', delta: -1 };
const bravoWin: StationCommand = { type: 'adjustWin', side: 'bravo', delta: 1 };

describe('ブロックの割り当て', () => {
  it('最初の配信カードを表示し、上の枠をアルファにする', () => {
    const station = assigned();
    expect(station.current).toBe('b:E');
    expect(names(station)).toEqual(['b-1', 'b-2']);
    expect(score(station)).toEqual([0, 0]);
  });

  it('別のブロックに切り替えて戻っても、スコアが残る', () => {
    let station = run(assigned(), alphaWin);
    station = run(station, { type: 'selectBlock', blockId: 'x' });
    expect(station.current).toBe('x:C');
    station = run(station, { type: 'selectBlock', blockId: 'b' });
    expect(score(station)).toEqual([1, 0]);
  });
});

describe('割り当て直したときの続きから', () => {
  const winTwice = (station: StationState) => run(run(station, alphaWin), alphaWin);
  const next: StationCommand = { type: 'step', direction: 'next' };
  const restart = (station: StationState) => assignBlock(station, block, makeSettings());
  const autoAdvance = (station: StationState) => tick(station, context({ now: station.advanceAt! }))!;

  it('決着したカードを飛ばし、途中のカードから元の勝利数で再開する', () => {
    const station = restart(run(run(winTwice(assigned()), next), bravoWin));
    expect(station).toMatchObject({ current: 'b:C', cursor: 1, advanceAt: null });
    expect(score(station)).toEqual([0, 1]);
  });

  it('「次の試合へ」で飛ばしたカードは決着していないので、そこに戻る', () => {
    expect(restart(run(assigned(), next)).current).toBe('b:E');
  });

  it('すべて決着していれば空表示にし、「前の試合へ」で最後のカードに戻れる', () => {
    let station = assigned();
    for (let i = 0; i < 3; i++) station = run(winTwice(station), next);
    station = restart(station);
    expect(station.current).toBeNull();
    expect(run(station, { type: 'step', direction: 'prev' }).current).toBe('b:A');
  });

  it('飛ばしたカードに戻ったあとの自動進行は、決着済みのカードを飛ばして続きに進む', () => {
    let station = restart(winTwice(run(assigned(), next)));
    expect(station.current).toBe('b:E');
    station = autoAdvance(winTwice(station));
    expect(station.current).toBe('b:A');
    expect(applyDetection(station, 'alpha', context()).accepted).toBe(true);
  });

  it('残りの試合に、後ろにある決着済みのカードを数えない', () => {
    expect(undecidedAhead(restart(winTwice(run(assigned(), next))), 2)).toBe(1);
  });

  it('手で押す「次の試合へ」では、決着済みのカードも見返せる', () => {
    expect(run(restart(winTwice(run(assigned(), next))), next).current).toBe('b:C');
  });

  it('後ろに決着済みのカードしかなければ、自動進行で空表示にする', () => {
    const late = { key: 'finals:g:Q', teamIds: ['b-3', 'b-4'] as [string, string] };
    const early = { key: 'finals:g:A', teamIds: ['b-1', 'b-2'] as [string, string] };
    const played = winTwice(assignCards(emptyStation(), [late], makeSettings()));
    const station = winTwice(assignCards(played, [early, late], makeSettings()));
    expect(autoAdvance(station)).toMatchObject({ current: null, cursor: 2 });
  });

  it('続きから何が始まるかを、履歴に出す言葉で表す', () => {
    const resumed = restart(winTwice(assigned()));
    expect([describeStart(resumed, tournament), undecidedAhead(resumed, 2)]).toEqual([
      'チームb-1 対 チームb-3',
      1,
    ]);
    let done = assigned();
    for (let i = 0; i < 3; i++) done = run(winTwice(done), next);
    expect([describeStart(restart(done), tournament), undecidedAhead(restart(done), 2)]).toEqual(['すべて決着済み', 0]);
    expect(describeStart(clearBlock(done), tournament)).toBe('カードなし');
    const selected = applyCommand(done, { type: 'selectBlock', blockId: 'b' }, context());
    expect(selected).toMatchObject({ ok: true, message: `ブロック ${block.name} に切り替え(すべて決着済み)` });
  });

  it('決着したかどうかは、いまの先取数で決める', () => {
    const station = assignBlock(winTwice(assigned()), block, makeSettings({ bestOf: 5 }));
    expect(station.current).toBe('b:E');
  });

  it('勝利数をリセットしたあとは、1 枚目から始まる', () => {
    expect(restart(resetScores(run(winTwice(assigned()), next))).current).toBe('b:E');
  });
});

describe('再取得でカードのチームが変わったとき', () => {
  const withTeams = (teamIds: [string, string]) => ({
    ...block,
    cards: block.cards.map((card) => (card.key === 'b:E' ? { ...card, teamIds } : card)),
  });

  it('ブロックを割り当て直すと、前のチームのスコアを持ち越さない', () => {
    const station = assignBlock(run(assigned(), alphaWin), withTeams(['b-1', 'b-3']), makeSettings());
    expect(names(station)).toEqual(['b-1', 'b-3']);
    expect(score(station)).toEqual([0, 0]);
  });

  it('カードを選び直しても、前のチームのスコアを持ち越さない', () => {
    const reseeded = makeTournament([withTeams(['b-1', 'b-3']), other]);
    let station = run(run(assigned(), alphaWin), { type: 'step', direction: 'next' });
    station = run(station, { type: 'selectCard', cardKey: 'b:E' }, context({ tournament: reseeded }));
    expect(names(station)).toEqual(['b-1', 'b-3']);
    expect(score(station)).toEqual([0, 0]);
  });

  it('枠の上下が入れ替わり、まだ 0-0 なら、新しい上の枠をアルファにする', () => {
    const swappedByHand = run(assigned(), { type: 'swap' });
    for (const before of [assigned(), swappedByHand]) {
      expect(names(assignBlock(before, withTeams(['b-2', 'b-1']), makeSettings()))).toEqual(['b-2', 'b-1']);
    }
  });

  it('枠が変わっていなければ、0-0 のカードの手動の入れ替えを残す', () => {
    const station = assignBlock(run(assigned(), { type: 'swap' }), block, makeSettings());
    expect(names(station)).toEqual(['b-2', 'b-1']);
  });

  it('枠の上下が入れ替わっても、勝利数の付いたカードは表示とスコアを残す', () => {
    const station = assignBlock(run(assigned(), alphaWin), withTeams(['b-2', 'b-1']), makeSettings());
    expect(names(station)).toEqual(['b-1', 'b-2']);
    expect(score(station)).toEqual([1, 0]);
  });
});

describe('勝利数の増減', () => {
  it('先取数に達したら決着し、保持時間のあと次のカードへ進む', () => {
    let station = run(assigned(), alphaWin);
    expect(station.advanceAt).toBeNull();
    station = run(station, alphaWin);
    expect(station.advanceAt).toBe(1_000_000 + 60_000);
    expect(tick(station, context({ now: 1_000_000 + 59_999 }))).toBeNull();
    const advanced = tick(station, context({ now: 1_000_000 + 60_000 }))!;
    expect(advanced.current).toBe('b:C');
    expect(advanced.advanceAt).toBeNull();
  });

  it('保持中に −1 で決着が取り消されたら、自動進行も取り消す', () => {
    let station = run(run(assigned(), alphaWin), alphaWin);
    station = run(station, alphaLose);
    expect(station.advanceAt).toBeNull();
    expect(score(station)).toEqual([1, 0]);
  });

  it('先取数を超える加算と 0 未満への減算は受け付けない', () => {
    const decided = run(run(assigned(), alphaWin), alphaWin);
    expect(applyCommand(decided, alphaWin, context()).ok).toBe(false);
    expect(applyCommand(assigned(), alphaLose, context()).ok).toBe(false);
  });

  it('BO5 では 3 勝で決着する', () => {
    const ctx = context({ settings: makeSettings({ bestOf: 5 }) });
    let station = run(run(assigned(), alphaWin, ctx), alphaWin, ctx);
    expect(station.advanceAt).toBeNull();
    station = run(station, alphaWin, ctx);
    expect(station.advanceAt).not.toBeNull();
  });

  it('カードがない Station では受け付けない', () => {
    expect(applyCommand(emptyStation(), alphaWin, context()).ok).toBe(false);
  });
});

describe('前の試合へ・次の試合へ', () => {
  it('誤って進んだあとに戻ると、元のスコアが復元される', () => {
    let station = run(run(assigned(), alphaWin), alphaWin);
    station = tick(station, context({ now: 2_000_000 }))!;
    expect(score(station)).toEqual([0, 0]);
    station = run(station, { type: 'step', direction: 'prev' });
    expect(station.current).toBe('b:E');
    expect(score(station)).toEqual([2, 0]);
    expect(station.advanceAt).toBeNull();
    station = run(station, alphaLose);
    expect(score(station)).toEqual([1, 0]);
  });

  it('最後のカードの次は空表示になり、戻ると最後のカードが出る', () => {
    let station = assigned();
    for (let i = 0; i < 3; i++) station = run(station, { type: 'step', direction: 'next' });
    expect(station.current).toBeNull();
    expect(resolveStationView(station, tournament, 2)).toBeNull();
    expect(applyCommand(station, { type: 'step', direction: 'next' }, context()).ok).toBe(false);
    station = run(station, { type: 'step', direction: 'prev' });
    expect(station.current).toBe('b:A');
  });

  it('最初のカードより前には戻れない', () => {
    expect(applyCommand(assigned(), { type: 'step', direction: 'prev' }, context()).ok).toBe(false);
  });
});

describe('アルファ・ブラボーの入れ替え', () => {
  it('チームと勝利数が一緒に反対側へ移り、以降の加算先も変わる', () => {
    let station = run(assigned(), alphaWin);
    station = run(station, { type: 'swap' });
    expect(names(station)).toEqual(['b-2', 'b-1']);
    expect(score(station)).toEqual([0, 1]);
    station = run(station, alphaWin);
    expect(score(station)).toEqual([1, 1]);
  });

  it('入れ替えはそのカード限りで、次のカードは上の枠がアルファに戻る', () => {
    let station = run(assigned(), { type: 'swap' });
    station = run(station, { type: 'step', direction: 'next' });
    expect(names(station)).toEqual(['b-1', 'b-3']);
  });
});

describe('カードの変更', () => {
  it('同じラウンドのもう一方のカードに切り替えても、次の試合は配信順の続きになる', () => {
    let station = run(assigned(), { type: 'selectCard', cardKey: 'b:F' });
    expect(names(station)).toEqual(['b-3', 'b-4']);
    station = run(station, { type: 'step', direction: 'next' });
    expect(station.current).toBe('b:C');
  });

  it('配信カードを選ぶと、その位置から続きが進む', () => {
    let station = run(assigned(), { type: 'selectCard', cardKey: 'b:A' });
    station = run(station, { type: 'step', direction: 'prev' });
    expect(station.current).toBe('b:C');
  });

  it('全チームから 2 チームを自由に選べる', () => {
    const station = run(assigned(), { type: 'selectCustom', teamIds: ['b-4', 'x-1'] });
    expect(names(station)).toEqual(['b-4', 'x-1']);
    expect(resolveStationView(station, tournament, 2)?.blockName).toBeNull();
  });

  it('自由に選び直した同じ組は、前に入れ替えていても選んだ順に並べ、勝利数はチームに付けたまま残す', () => {
    const select: StationCommand = { type: 'selectCustom', teamIds: ['b-4', 'x-1'] };
    let station = run(run(run(assigned(), select), { type: 'swap' }), alphaWin);
    expect(names(station)).toEqual(['x-1', 'b-4']);
    station = run(run(station, { type: 'selectCard', cardKey: 'b:E' }), select);
    expect(names(station)).toEqual(['b-4', 'x-1']);
    expect(score(station)).toEqual([0, 1]);
  });

  it('表示中のカードを選び直しても、決着後の自動進行を取り消さない', () => {
    const custom: StationCommand = { type: 'selectCustom', teamIds: ['b-4', 'x-1'] };
    const finals = assignCards(emptyStation(), [{ key: 'finals:g:A', teamIds: ['b-1', 'b-2'] }], makeSettings());
    for (const [station, again] of [
      [assigned(), { type: 'selectCard', cardKey: 'b:E' }],
      [finals, { type: 'selectCard', cardKey: 'finals:g:A' }],
      [run(assigned(), custom), custom],
    ] as [StationState, StationCommand][]) {
      const decided = run(run(station, alphaWin), alphaWin);
      expect(decided.advanceAt).not.toBeNull();
      expect(run(decided, again)).toBe(decided);
    }
  });

  it('表示中のカードでも、チームが変わっていれば選び直すと新しい組になる', () => {
    const cards = block.cards.map((card) => (card.key === 'b:E' ? { ...card, teamIds: ['b-1', 'b-3'] as [string, string] } : card));
    const ctx = context({ tournament: makeTournament([{ ...block, cards }, other]) });
    const station = run(run(run(assigned(), alphaWin), alphaWin), { type: 'selectCard', cardKey: 'b:E' }, ctx);
    expect(names(station)).toEqual(['b-1', 'b-3']);
    expect(station.advanceAt).toBeNull();
  });

  it('同じチーム同士や存在しないチームは選べない', () => {
    expect(applyCommand(assigned(), { type: 'selectCustom', teamIds: ['b-1', 'b-1'] }, context()).ok).toBe(false);
    expect(applyCommand(assigned(), { type: 'selectCustom', teamIds: ['b-1', 'nobody'] }, context()).ok).toBe(false);
  });

  it('カードを変えると自動進行の待ちを取り消す', () => {
    let station = run(run(assigned(), bravoWin), bravoWin);
    expect(station.advanceAt).not.toBeNull();
    station = run(station, { type: 'selectCard', cardKey: 'b:C' });
    expect(station.advanceAt).toBeNull();
  });
});

describe('勝敗の検出', () => {
  const at = (seconds: number) => context({ now: 1_000_000 + seconds * 1000 });

  function detect(station: StationState, side: 'alpha' | 'bravo', seconds: number): StationState {
    const result = applyDetection(station, side, at(seconds));
    if (!result.accepted) throw new Error(result.message);
    return result.station;
  }

  it('検出した側のチームに 1 勝を加える', () => {
    const station = detect(assigned(), 'bravo', 0);
    expect(score(station)).toEqual([0, 1]);
    expect(station.lastDetectionAt).toBe(1_000_000);
  });

  it('直前に反映した検出から無視秒数以内の検出は無視する', () => {
    const station = detect(assigned(), 'alpha', 0);
    const duplicate = applyDetection(station, 'alpha', at(119));
    expect(duplicate).toMatchObject({ accepted: false, reason: 'cooldown' });
    expect(score(detect(station, 'bravo', 120))).toEqual([1, 1]);
  });

  it('無視された検出は、無視秒数の起点にならない', () => {
    let station = detect(assigned(), 'alpha', 0);
    expect(applyDetection(station, 'alpha', at(100)).accepted).toBe(false);
    station = detect(station, 'alpha', 120);
    expect(score(station)).toEqual([2, 0]);
  });

  it('手動の加算は、無視秒数の起点にならない', () => {
    const station = run(assigned(), alphaWin);
    expect(score(detect(station, 'alpha', 1))).toEqual([2, 0]);
  });

  it('カードがない Station への検出は無視する', () => {
    expect(applyDetection(emptyStation(), 'alpha', at(0))).toMatchObject({ accepted: false, reason: 'no_card' });
  });

  it('決着済みのカードへの検出は無視する', () => {
    const station = detect(detect(assigned(), 'alpha', 0), 'alpha', 120);
    expect(station.advanceAt).toBe(1_000_000 + 120_000 + 60_000);
    expect(applyDetection(station, 'bravo', at(300))).toMatchObject({ accepted: false, reason: 'decided' });
  });

  it('次のカードへ進んだ直後に届いた再検出は、無視秒数で防ぐ', () => {
    let station = detect(detect(assigned(), 'alpha', 0), 'alpha', 130);
    station = tick(station, context({ now: 1_000_000 + 190_000 }))!;
    expect(station.current).toBe('b:C');
    expect(applyDetection(station, 'alpha', at(195))).toMatchObject({ accepted: false, reason: 'cooldown' });
    expect(score(station)).toEqual([0, 0]);
  });

  it('入れ替え後は、検出した側にいるチームに加える', () => {
    let station = run(assigned(), { type: 'swap' });
    station = detect(station, 'alpha', 0);
    expect(names(station)).toEqual(['b-2', 'b-1']);
    expect(score(station)).toEqual([1, 0]);
  });
});

describe('先取数の変更', () => {
  const bo5 = context({ settings: makeSettings({ bestOf: 5 }) });

  it('BO5 から BO3 に変えると、2 勝のカードは決着して自動進行を待つ', () => {
    const station = run(run(assigned(), alphaWin, bo5), alphaWin, bo5);
    expect(station.advanceAt).toBeNull();
    expect(reevaluate(station, context())?.advanceAt).toBe(1_000_000 + 60_000);
  });

  it('BO3 から BO5 に変えると、2 勝で待っていた自動進行を取り消す', () => {
    const station = run(run(assigned(), alphaWin), alphaWin);
    expect(reevaluate(station, bo5)?.advanceAt).toBeNull();
  });

  it('決着の有無が変わらない Station は、そのままにする', () => {
    expect(reevaluate(run(assigned(), alphaWin), bo5)).toBeNull();
    expect(reevaluate(emptyStation(), bo5)).toBeNull();
  });
});

describe('winsInOrder', () => {
  const played = run(assigned(), alphaWin).cards['b:E'];

  it('記録と同じ 2 チームなら、渡した順に勝利数を並べる', () => {
    expect(winsInOrder(played, ['b-1', 'b-2'])).toEqual([1, 0]);
    expect(winsInOrder(played, ['b-2', 'b-1'])).toEqual([0, 1]);
  });

  it('記録がないか、違う組の記録なら 0-0 にする', () => {
    expect(winsInOrder(undefined, ['b-1', 'b-2'])).toEqual([0, 0]);
    expect(winsInOrder(played, ['b-1', 'b-4'])).toEqual([0, 0]);
  });
});

describe('決勝トーナメントのカードの割り当て', () => {
  const first = { key: 'finals:g:A', teamIds: ['b-1', 'b-2'] as [string, string] };
  const second = { key: 'finals:g:Q', teamIds: ['b-3', 'b-4'] as [string, string] };

  it('ブロックなしで、渡した順にカードを並べて 1 枚目を表示する', () => {
    const station = assignCards(assigned(), [first, second], makeSettings());
    expect(station.blockId).toBeNull();
    expect(station.sequence).toEqual(['finals:g:A', 'finals:g:Q']);
    expect(names(station)).toEqual(['b-1', 'b-2']);
  });

  it('開始し直すと、決着した試合を飛ばして続きから始め、あとから決まった試合にも進む', () => {
    const decided = run(run(assignCards(emptyStation(), [first], makeSettings()), alphaWin), alphaWin);
    expect(assignCards(decided, [first], makeSettings()).current).toBeNull();
    expect(assignCards(decided, [first, second], makeSettings()).current).toBe('finals:g:Q');
  });

  it('1 試合目が決着して保持時間が過ぎると、2 試合目に進む', () => {
    let station = assignCards(emptyStation(), [first, second], makeSettings());
    station = run(run(station, alphaWin), alphaWin);
    station = tick(station, context({ now: station.advanceAt! }))!;
    expect(station.current).toBe('finals:g:Q');
    expect(names(station)).toEqual(['b-3', 'b-4']);
  });

  it('並んでいるカードを直接選べる', () => {
    let station = assignCards(emptyStation(), [first, second], makeSettings());
    station = run(station, { type: 'selectCard', cardKey: 'finals:g:Q' });
    expect(names(station)).toEqual(['b-3', 'b-4']);
    station = run(station, { type: 'step', direction: 'prev' });
    expect(station.current).toBe('finals:g:A');
    expect(applyCommand(station, { type: 'selectCard', cardKey: 'finals:g:ZZ' }, context()).ok).toBe(false);
  });

  it('カードがなければ空表示にする', () => {
    const station = assignCards(assigned(), [], makeSettings());
    expect(station.current).toBeNull();
    expect(station.sequence).toEqual([]);
  });

  it('勝者が入れ替わって対戦が変わったカードは、スコアを引き継がない', () => {
    let station = run(assignCards(emptyStation(), [first], makeSettings()), alphaWin);
    station = assignCards(station, [{ key: 'finals:g:A', teamIds: ['b-1', 'b-4'] }], makeSettings());
    expect(score(station)).toEqual([0, 0]);
  });
});

describe('勝利数のリセット', () => {
  const played = (): StationState => {
    const first = run(run(assigned(), alphaWin), { type: 'swap' });
    return run(run(run(first, { type: 'step', direction: 'next' }), bravoWin), bravoWin);
  };

  it('表示中のカードだけでなく、前に終えたカードの勝利数も 0 に戻す', () => {
    const reset = resetScores(played());
    expect(score(reset)).toEqual([0, 0]);
    expect(score(run(reset, { type: 'step', direction: 'prev' }))).toEqual([0, 0]);
  });

  it('アルファ・ブラボーの入れ替えも元に戻す', () => {
    const before = run(played(), { type: 'step', direction: 'prev' });
    expect(names(before)).toEqual(['b-2', 'b-1']);
    expect(names(resetScores(before))).toEqual(['b-1', 'b-2']);
  });

  it('ブロック、試合の順番、表示中のカードは変えない', () => {
    const before = played();
    const { blockId, sequence, cursor, current } = before;
    expect(resetScores(before)).toMatchObject({ blockId, sequence, cursor, current });
  });

  it('決着後の自動進行を取り消す', () => {
    const before = played();
    expect(tick(before, context({ now: Infinity }))).not.toBeNull();
    expect(tick(resetScores(before), context({ now: Infinity }))).toBeNull();
  });

  it('リセットの直後に届いた検出を、二重検出として無視しない', () => {
    const detected = applyDetection(assigned(), 'alpha', context());
    if (!detected.accepted) throw new Error(detected.message);
    expect(applyDetection(detected.station, 'alpha', context()).accepted).toBe(false);
    expect(applyDetection(resetScores(detected.station), 'alpha', context()).accepted).toBe(true);
  });
});
