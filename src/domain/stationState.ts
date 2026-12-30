import type { Block, CardState, Settings, StationState, Tournament } from '../schemas';
import type { Side, StationCommand } from './commands';
import { buildSequence, customCardKey } from './roundRobin';

export type CommandContext = {
  tournament: Tournament;
  settings: Settings;
  now: number;
};

const SIDE_LABEL: Record<Side, string> = { alpha: 'アルファ', bravo: 'ブラボー' };

export type CommandResult = { ok: true; station: StationState; message: string } | { ok: false; error: string };

export function emptyStation(): StationState {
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

export function currentCard(station: StationState): CardState | null {
  return station.current ? (station.cards[station.current] ?? null) : null;
}

export function shownState(station: StationState): string {
  const card = currentCard(station);
  return JSON.stringify([station.cursor, station.current, card && [card.teamIds, card.swapped, card.wins]]);
}

const RELATIVE_COMMANDS: StationCommand['type'][] = ['adjustWin', 'swap', 'step'];

export function isOutdated(station: StationState, command: StationCommand, seen: string): boolean {
  return RELATIVE_COMMANDS.includes(command.type) && seen !== shownState(station);
}

function newCardState(teamIds: [string, string], blockId: string | null): CardState {
  return { teamIds, blockId, swapped: false, wins: [0, 0] };
}

function hasSameTeams(card: CardState, teamIds: [string, string]): boolean {
  return teamIds.every((teamId) => card.teamIds.includes(teamId));
}

function cardStateFor(existing: CardState | undefined, teamIds: [string, string], blockId: string | null): CardState {
  if (!existing || !hasSameTeams(existing, teamIds)) return newCardState(teamIds, blockId);
  const reordered = existing.teamIds[0] !== teamIds[0];
  const played = existing.wins.some((wins) => wins > 0);
  return reordered && !played ? newCardState(teamIds, blockId) : existing;
}

export function winsInOrder(card: CardState | undefined, teamIds: [string, string]): [number, number] {
  if (!card || !hasSameTeams(card, teamIds)) return [0, 0];
  return card.teamIds[0] === teamIds[0] ? card.wins : [card.wins[1], card.wins[0]];
}

function show(station: StationState, current: string | null, cursor: number): StationState {
  return { ...station, current, cursor, advanceAt: null };
}

function select(station: StationState, key: string, card: CardState, cursor: number): StationState {
  const before = station.cards[key];
  if (station.current === key && before === card) return station;
  const next = { ...station, cards: { ...station.cards, [key]: card } };
  return station.current === key && hasSameTeams(before, card.teamIds) ? next : show(next, key, cursor);
}

function isUndecidedAt(station: StationState, index: number, winTarget: number): boolean {
  return !isDecided(station.cards[station.sequence[index]], winTarget);
}

function showUndecidedFrom(station: StationState, start: number, settings: Settings): StationState {
  const { sequence } = station;
  const index = sequence.findIndex((_, i) => i >= start && isUndecidedAt(station, i, winTargetOf(settings)));
  const cursor = index < 0 ? sequence.length : index;
  return show(station, sequence[cursor] ?? null, cursor);
}

export function undecidedAhead(station: StationState, winTarget: number): number {
  return station.sequence.filter((_, i) => i > station.cursor && isUndecidedAt(station, i, winTarget)).length;
}

export function assignBlock(station: StationState, block: Block, settings: Settings): StationState {
  const cards = { ...station.cards };
  for (const card of block.cards) {
    cards[card.key] = cardStateFor(cards[card.key], card.teamIds, block.id);
  }
  const sequence = buildSequence(block, settings.roundOrder);
  return showUndecidedFrom({ ...station, blockId: block.id, sequence, cards }, 0, settings);
}

export function assignCards(
  station: StationState,
  list: { key: string; teamIds: [string, string] }[],
  settings: Settings,
): StationState {
  const cards = { ...station.cards };
  for (const card of list) {
    cards[card.key] = cardStateFor(cards[card.key], card.teamIds, null);
  }
  const sequence = list.map((card) => card.key);
  return showUndecidedFrom({ ...station, blockId: null, sequence, cards }, 0, settings);
}

export function clearBlock(station: StationState): StationState {
  return show({ ...station, blockId: null, sequence: [] }, null, 0);
}

export function step(station: StationState, direction: 'prev' | 'next'): StationState {
  const delta = direction === 'next' ? 1 : -1;
  const cursor = Math.min(Math.max(station.cursor + delta, 0), station.sequence.length);
  return show(station, station.sequence[cursor] ?? null, cursor);
}

function withCurrentCard(station: StationState, card: CardState, ctx: CommandContext): StationState {
  if (!station.current) return station;
  const decided = isDecided(card, winTargetOf(ctx.settings));
  const advanceAt = decided ? (station.advanceAt ?? ctx.now + ctx.settings.holdSeconds * 1000) : null;
  return { ...station, cards: { ...station.cards, [station.current]: card }, advanceAt };
}

export function addWin(station: StationState, side: Side, delta: 1 | -1, ctx: CommandContext): StationState | null {
  const card = currentCard(station);
  if (!card) return null;
  const index = teamIndexOf(card, side);
  const value = Math.min(Math.max(card.wins[index] + delta, 0), winTargetOf(ctx.settings));
  if (value === card.wins[index]) return null;
  const wins: [number, number] = [card.wins[0], card.wins[1]];
  wins[index] = value;
  return withCurrentCard(station, { ...card, wins }, ctx);
}

export function reevaluate(station: StationState, ctx: CommandContext): StationState | null {
  const card = currentCard(station);
  if (!card) return null;
  const decided = isDecided(card, winTargetOf(ctx.settings));
  if (decided === (station.advanceAt !== null)) return null;
  return { ...station, advanceAt: decided ? ctx.now + ctx.settings.holdSeconds * 1000 : null };
}

export function resetScores(station: StationState): StationState {
  const cards = Object.fromEntries(
    Object.entries(station.cards).map(([key, card]) => [key, newCardState(card.teamIds, card.blockId)]),
  );
  return { ...station, cards, advanceAt: null, lastDetectionAt: null };
}

export type IgnoreReason = 'no_card' | 'decided' | 'cooldown';

export type DetectionResult =
  | { accepted: true; station: StationState; message: string }
  | { accepted: false; reason: IgnoreReason; message: string };

export function applyDetection(station: StationState, side: Side, ctx: CommandContext): DetectionResult {
  const ignored = (reason: IgnoreReason, detail: string): DetectionResult => ({
    accepted: false,
    reason,
    message: `${SIDE_LABEL[side]}勝ちの検出を無視(${detail})`,
  });
  const card = currentCard(station);
  if (!card) return ignored('no_card', 'カードが設定されていない');
  if (isDecided(card, winTargetOf(ctx.settings))) return ignored('decided', 'すでに決着している');
  const ignoreMs = ctx.settings.ignoreSeconds * 1000;
  if (station.lastDetectionAt !== null && ctx.now - station.lastDetectionAt < ignoreMs) {
    return ignored('cooldown', `直前の検出から ${ctx.settings.ignoreSeconds} 秒以内`);
  }
  const next = addWin(station, side, 1, ctx);
  if (!next) return ignored('decided', 'すでに決着している');
  const decided = next.advanceAt !== null ? '、決着' : '';
  return {
    accepted: true,
    station: { ...next, lastDetectionAt: ctx.now },
    message: `${SIDE_LABEL[side]}勝ちを検出(${scoreText(currentCard(next)!)}${decided})`,
  };
}

export function tick(station: StationState, { now, settings }: Pick<CommandContext, 'now' | 'settings'>): StationState | null {
  if (station.advanceAt === null || now < station.advanceAt) return null;
  return showUndecidedFrom(station, station.cursor + 1, settings);
}

function teamName(tournament: Tournament, teamId: string): string {
  return tournament.teams[teamId]?.name || teamId;
}

function scoreText(card: CardState): string {
  const alpha = teamIndexOf(card, 'alpha');
  const bravo = teamIndexOf(card, 'bravo');
  return `${card.wins[alpha]}-${card.wins[bravo]}`;
}

export function describeCard(station: StationState, tournament: Tournament): string {
  const card = currentCard(station);
  if (!card) return 'カードなし';
  const alpha = teamName(tournament, card.teamIds[teamIndexOf(card, 'alpha')]);
  const bravo = teamName(tournament, card.teamIds[teamIndexOf(card, 'bravo')]);
  return `${alpha} 対 ${bravo}`;
}

export function describeStart(station: StationState, tournament: Tournament): string {
  const finished = station.current === null && station.sequence.length > 0;
  return finished ? 'すべて決着済み' : describeCard(station, tournament);
}

export function applyCommand(station: StationState, command: StationCommand, ctx: CommandContext): CommandResult {
  const { tournament, settings } = ctx;
  switch (command.type) {
    case 'selectBlock': {
      const block = tournament.blocks.find((b) => b.id === command.blockId);
      if (!block) return { ok: false, error: 'ブロックが見つかりません' };
      const next = assignBlock(station, block, settings);
      return { ok: true, station: next, message: `ブロック ${block.name} に切り替え(${describeStart(next, tournament)})` };
    }
    case 'selectCard': {
      const card = tournament.blocks.flatMap((b) => b.cards).find((c) => c.key === command.cardKey);
      const index = station.sequence.indexOf(command.cardKey);
      const existing = station.cards[command.cardKey];
      const selected = card ? cardStateFor(existing, card.teamIds, card.blockId) : index >= 0 ? existing : undefined;
      if (!selected) return { ok: false, error: 'カードが見つかりません' };
      const next = select(station, command.cardKey, selected, index >= 0 ? index : station.cursor);
      return { ok: true, station: next, message: `カードを変更(${describeCard(next, tournament)})` };
    }
    case 'selectCustom': {
      const [first, second] = command.teamIds;
      if (first === second) return { ok: false, error: '同じチームは選べません' };
      if (!tournament.teams[first] || !tournament.teams[second]) {
        return { ok: false, error: 'チームが見つかりません' };
      }
      const key = customCardKey(command.teamIds);
      const existing = station.cards[key] ?? newCardState(command.teamIds, null);
      const next = select(station, key, existing.swapped ? { ...existing, swapped: false } : existing, station.cursor);
      return { ok: true, station: next, message: `カードを自由選択(${describeCard(next, tournament)})` };
    }
    case 'adjustWin': {
      const next = addWin(station, command.side, command.delta, ctx);
      if (!next) return { ok: false, error: '勝利数を変更できません' };
      const card = currentCard(next)!;
      const sign = command.delta > 0 ? '+1' : '−1';
      const decided = next.advanceAt !== null && station.advanceAt === null ? '、決着' : '';
      return { ok: true, station: next, message: `${SIDE_LABEL[command.side]} ${sign}(${scoreText(card)}${decided})` };
    }
    case 'swap': {
      const card = currentCard(station);
      if (!card || !station.current) return { ok: false, error: 'カードがありません' };
      const next = { ...station, cards: { ...station.cards, [station.current]: { ...card, swapped: !card.swapped } } };
      return { ok: true, station: next, message: `アルファ・ブラボーを入れ替え(${describeCard(next, tournament)})` };
    }
    case 'step': {
      const next = step(station, command.direction);
      if (next.cursor === station.cursor && next.current === station.current) {
        return { ok: false, error: command.direction === 'next' ? '次の試合はありません' : '前の試合はありません' };
      }
      const label = command.direction === 'next' ? '次の試合へ' : '前の試合へ';
      return { ok: true, station: next, message: `${label}(${describeCard(next, tournament)})` };
    }
  }
}
