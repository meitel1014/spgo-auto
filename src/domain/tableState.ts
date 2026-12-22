import type { Block, CardState, Settings, TableState, Tournament } from '../schemas';
import type { Side, TableCommand } from './commands';
import { buildSequence, customCardKey } from './roundRobin';

export type CommandContext = {
  tournament: Tournament;
  settings: Settings;
  now: number;
};

const SIDE_LABEL: Record<Side, string> = { alpha: 'アルファ', bravo: 'ブラボー' };

export type CommandResult = { ok: true; table: TableState; message: string } | { ok: false; error: string };

export function emptyTable(): TableState {
  return {
    blockId: null,
    sequence: [],
    cursor: 0,
    current: null,
    cards: {},
    advanceAt: null,
    lastDetectionAt: null,
  };
}

export function winTargetOf(settings: Pick<Settings, 'bestOf'>): number {
  return (settings.bestOf + 1) / 2;
}

export function isDecided(card: CardState, winTarget: number): boolean {
  return Math.max(card.wins[0], card.wins[1]) >= winTarget;
}

export function teamIndexOf(card: CardState, side: Side): 0 | 1 {
  const alphaIndex = card.swapped ? 1 : 0;
  return side === 'alpha' ? alphaIndex : alphaIndex === 0 ? 1 : 0;
}

export function currentCard(table: TableState): CardState | null {
  return table.current ? (table.cards[table.current] ?? null) : null;
}

function newCardState(teamIds: [string, string], blockId: string | null): CardState {
  return { teamIds, blockId, swapped: false, wins: [0, 0] };
}

function hasSameTeams(card: CardState, teamIds: [string, string]): boolean {
  return teamIds.every((teamId) => card.teamIds.includes(teamId));
}

function cardStateFor(existing: CardState | undefined, teamIds: [string, string], blockId: string | null): CardState {
  return existing && hasSameTeams(existing, teamIds) ? existing : newCardState(teamIds, blockId);
}

function show(table: TableState, current: string | null, cursor: number): TableState {
  return { ...table, current, cursor, advanceAt: null };
}

export function assignBlock(table: TableState, block: Block, settings: Settings): TableState {
  const cards = { ...table.cards };
  for (const card of block.cards) {
    cards[card.key] = cardStateFor(cards[card.key], card.teamIds, block.id);
  }
  const sequence = buildSequence(block, settings.roundOrder);
  return show({ ...table, blockId: block.id, sequence, cards }, sequence[0] ?? null, 0);
}

export function clearBlock(table: TableState): TableState {
  return show({ ...table, blockId: null, sequence: [] }, null, 0);
}

export function step(table: TableState, direction: 'prev' | 'next'): TableState {
  const delta = direction === 'next' ? 1 : -1;
  const cursor = Math.min(Math.max(table.cursor + delta, 0), table.sequence.length);
  return show(table, table.sequence[cursor] ?? null, cursor);
}

function withCurrentCard(table: TableState, card: CardState, ctx: CommandContext): TableState {
  if (!table.current) return table;
  const decided = isDecided(card, winTargetOf(ctx.settings));
  const advanceAt = decided ? (table.advanceAt ?? ctx.now + ctx.settings.holdSeconds * 1000) : null;
  return { ...table, cards: { ...table.cards, [table.current]: card }, advanceAt };
}

export function addWin(table: TableState, side: Side, delta: 1 | -1, ctx: CommandContext): TableState | null {
  const card = currentCard(table);
  if (!card) return null;
  const index = teamIndexOf(card, side);
  const value = Math.min(Math.max(card.wins[index] + delta, 0), winTargetOf(ctx.settings));
  if (value === card.wins[index]) return null;
  const wins: [number, number] = [card.wins[0], card.wins[1]];
  wins[index] = value;
  return withCurrentCard(table, { ...card, wins }, ctx);
}

export function reevaluate(table: TableState, ctx: CommandContext): TableState | null {
  const card = currentCard(table);
  if (!card) return null;
  const decided = isDecided(card, winTargetOf(ctx.settings));
  if (decided === (table.advanceAt !== null)) return null;
  return { ...table, advanceAt: decided ? ctx.now + ctx.settings.holdSeconds * 1000 : null };
}

export type IgnoreReason = 'no_card' | 'decided' | 'cooldown';

export type DetectionResult =
  | { accepted: true; table: TableState; message: string }
  | { accepted: false; reason: IgnoreReason; message: string };

export function applyDetection(table: TableState, side: Side, ctx: CommandContext): DetectionResult {
  const ignored = (reason: IgnoreReason, detail: string): DetectionResult => ({
    accepted: false,
    reason,
    message: `${SIDE_LABEL[side]}勝ちの検出を無視(${detail})`,
  });
  const card = currentCard(table);
  if (!card) return ignored('no_card', 'カードが設定されていない');
  if (isDecided(card, winTargetOf(ctx.settings))) return ignored('decided', 'すでに決着している');
  const ignoreMs = ctx.settings.ignoreSeconds * 1000;
  if (table.lastDetectionAt !== null && ctx.now - table.lastDetectionAt < ignoreMs) {
    return ignored('cooldown', `直前の検出から ${ctx.settings.ignoreSeconds} 秒以内`);
  }
  const next = addWin(table, side, 1, ctx);
  if (!next) return ignored('decided', 'すでに決着している');
  const decided = next.advanceAt !== null ? '、決着' : '';
  return {
    accepted: true,
    table: { ...next, lastDetectionAt: ctx.now },
    message: `${SIDE_LABEL[side]}勝ちを検出(${scoreText(currentCard(next)!)}${decided})`,
  };
}

export function tick(table: TableState, now: number): TableState | null {
  if (table.advanceAt === null || now < table.advanceAt) return null;
  return step(table, 'next');
}

function teamName(tournament: Tournament, teamId: string): string {
  return tournament.teams[teamId]?.name || teamId;
}

function scoreText(card: CardState): string {
  const alpha = teamIndexOf(card, 'alpha');
  const bravo = teamIndexOf(card, 'bravo');
  return `${card.wins[alpha]}-${card.wins[bravo]}`;
}

export function describeCard(table: TableState, tournament: Tournament): string {
  const card = currentCard(table);
  if (!card) return 'カードなし';
  const alpha = teamName(tournament, card.teamIds[teamIndexOf(card, 'alpha')]);
  const bravo = teamName(tournament, card.teamIds[teamIndexOf(card, 'bravo')]);
  return `${alpha} 対 ${bravo}`;
}

export function applyCommand(table: TableState, command: TableCommand, ctx: CommandContext): CommandResult {
  const { tournament, settings } = ctx;
  switch (command.type) {
    case 'selectBlock': {
      const block = tournament.blocks.find((b) => b.id === command.blockId);
      if (!block) return { ok: false, error: 'ブロックが見つかりません' };
      const next = assignBlock(table, block, settings);
      return { ok: true, table: next, message: `ブロック ${block.name} に切り替え(${describeCard(next, tournament)})` };
    }
    case 'selectCard': {
      const card = tournament.blocks.flatMap((b) => b.cards).find((c) => c.key === command.cardKey);
      if (!card) return { ok: false, error: 'カードが見つかりません' };
      const cards = { ...table.cards };
      cards[card.key] = cardStateFor(cards[card.key], card.teamIds, card.blockId);
      const index = table.sequence.indexOf(card.key);
      const next = show({ ...table, cards }, card.key, index >= 0 ? index : table.cursor);
      return { ok: true, table: next, message: `カードを変更(${describeCard(next, tournament)})` };
    }
    case 'selectCustom': {
      const [first, second] = command.teamIds;
      if (first === second) return { ok: false, error: '同じチームは選べません' };
      if (!tournament.teams[first] || !tournament.teams[second]) {
        return { ok: false, error: 'チームが見つかりません' };
      }
      const key = customCardKey(command.teamIds);
      const cards = { ...table.cards };
      cards[key] ??= newCardState(command.teamIds, null);
      const next = show({ ...table, cards }, key, table.cursor);
      return { ok: true, table: next, message: `カードを自由選択(${describeCard(next, tournament)})` };
    }
    case 'adjustWin': {
      const next = addWin(table, command.side, command.delta, ctx);
      if (!next) return { ok: false, error: '勝利数を変更できません' };
      const card = currentCard(next)!;
      const sign = command.delta > 0 ? '+1' : '−1';
      const decided = next.advanceAt !== null && table.advanceAt === null ? '、決着' : '';
      return { ok: true, table: next, message: `${SIDE_LABEL[command.side]} ${sign}(${scoreText(card)}${decided})` };
    }
    case 'swap': {
      const card = currentCard(table);
      if (!card || !table.current) return { ok: false, error: 'カードがありません' };
      const next = { ...table, cards: { ...table.cards, [table.current]: { ...card, swapped: !card.swapped } } };
      return { ok: true, table: next, message: `アルファ・ブラボーを入れ替え(${describeCard(next, tournament)})` };
    }
    case 'step': {
      const next = step(table, command.direction);
      if (next.cursor === table.cursor && next.current === table.current) {
        return { ok: false, error: command.direction === 'next' ? '次の試合はありません' : '前の試合はありません' };
      }
      const label = command.direction === 'next' ? '次の試合へ' : '前の試合へ';
      return { ok: true, table: next, message: `${label}(${describeCard(next, tournament)})` };
    }
  }
}
