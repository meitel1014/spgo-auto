import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StationCommand } from '../domain/commands';
import { shownState } from '../domain/stationState';
import { makeBlock, makeSettings, makeTournament } from '../domain/testFixtures';
import type { StationLogs, Stations } from '../schemas';
import { setupStations } from './stations';
import { createTestNodecg } from './testNodecg';

const block = makeBlock('b', 4);

function setup() {
  const app = createTestNodecg({ tournament: makeTournament([block]), settings: makeSettings(), stations: {}, stationLogs: {} });
  const store = setupStations(app.nodecg, [1]);
  store.reflectWave(1, 'WAVE 1', 'b');
  const state = () => app.valueOf<Stations>('stations')['1'];
  return {
    store,
    state,
    logs: () => app.valueOf<StationLogs>('stationLogs')['1'],
    press: (command: StationCommand, seen = shownState(state())) =>
      app.send('stationCommand', { station: 1, source: 'station', command, seen }),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('画面からの操作', () => {
  const next: StationCommand = { type: 'step', direction: 'next' };
  const win: StationCommand = { type: 'adjustWin', side: 'alpha', delta: 1 };

  it('押したときと表示が変わっていれば、続けて届いた同じ操作を断る', async () => {
    const { press, state } = setup();
    const seen = shownState(state());
    expect(await press(next, seen)).toBeNull();
    expect(await press(next, seen)).toContain('実行しませんでした');
    expect(state().current).toBe('b:C');
  });

  it('カードが同じでも、勝利数か左右が変わっていれば断る', async () => {
    const { press, state } = setup();
    const seen = shownState(state());
    expect(await press(win, seen)).toBeNull();
    expect(await press(win, seen)).toContain('実行しませんでした');
    expect(await press({ type: 'swap' }, seen)).toContain('実行しませんでした');
    expect(state().cards['b:E']).toMatchObject({ wins: [1, 0], swapped: false });
  });

  it('カードを直接選ぶ操作は、表示が変わっていても受け付ける', async () => {
    const { press, state } = setup();
    const seen = shownState(state());
    await press(win);
    expect(await press({ type: 'selectCard', cardKey: 'b:A' }, seen)).toBeNull();
    expect(state().current).toBe('b:A');
  });

  it('表示中のカードを選んだだけなら、履歴を増やさない', async () => {
    const { press, logs } = setup();
    const before = logs().length;
    expect(await press({ type: 'selectCard', cardKey: 'b:E' })).toBeNull();
    expect(logs()).toHaveLength(before);
  });
});

describe('開始の履歴', () => {
  const first = { key: 'finals:g:A', teamIds: ['b-1', 'b-2'] as [string, string] };
  const second = { key: 'finals:g:Q', teamIds: ['b-3', 'b-4'] as [string, string] };

  it('決勝を開始し直したときは、残っている試合だけを数える', async () => {
    const { store, press, logs } = setup();
    const start = () => {
      store.startFinals(1, '1回戦', [first, second]);
      return logs().at(-1)!.message;
    };
    const winTwice = async () => {
      for (let i = 0; i < 2; i++) expect(await press({ type: 'adjustWin', side: 'alpha', delta: 1 })).toBeNull();
    };
    expect(start()).toBe('1回戦 を開始(チームb-1 対 チームb-2、続けて 1 試合)');
    await winTwice();
    expect(start()).toBe('1回戦 を開始(チームb-3 対 チームb-4)');
    await winTwice();
    expect(start()).toBe('1回戦 を開始(すべて決着済み)');
  });

  it('WAVE を反映したときにすべて決着していれば、その旨を残す', async () => {
    const { store, press, logs } = setup();
    for (let i = 0; i < 3; i++) {
      await press({ type: 'adjustWin', side: 'alpha', delta: 1 });
      await press({ type: 'adjustWin', side: 'alpha', delta: 1 });
      await press({ type: 'step', direction: 'next' });
    }
    store.reflectWave(1, 'WAVE 1', 'b');
    expect(logs().at(-1)!.message).toBe(`WAVE 1 を反映(ブロック ${block.name}、すべて決着済み)`);
  });
});

describe('検出の履歴', () => {
  it('無視した検出に印を付ける', () => {
    const { store, logs } = setup();
    store.detect(1, 'alpha');
    store.detect(1, 'alpha');
    expect(logs().slice(-2).map((entry) => [entry.source, Boolean(entry.ignored)])).toEqual([
      ['detection', false],
      ['detection', true],
    ]);
  });
});
