import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBlock, makeTournament } from '../domain/testFixtures';
import { DEFAULT_SETTINGS } from '../schemas';
import type { NodeCG } from './nodecg';
import type { FetchResult } from './startgg';
import type { StationStore } from './stations';
import { setupWaves } from './waves';

const requests: { finish: (blockId: string) => void; fail: (error: Error) => void }[] = [];

vi.mock('./startgg', () => ({
  fetchTournament: () =>
    new Promise<FetchResult>((resolve, reject) => {
      const finish = (blockId: string) =>
        resolve({ tournament: makeTournament([makeBlock(blockId, 4)]), finals: { ok: true, sets: [], skipped: 0 }, seededBlocks: 0, emptyBlocks: [] });
      requests.push({ finish, fail: reject });
    }),
}));

const eventUrl = (name: string) => `https://www.start.gg/tournament/${name}/event/e`;

function setup() {
  const replicants: Record<string, { value?: unknown }> = { settings: { value: { ...DEFAULT_SETTINGS, startggUrl: eventUrl('a') } } };
  const listeners: Record<string, (data: unknown, ack: (error: string | null) => void) => void> = {};
  const nodecg = {
    Logger: class {
      info() {}
      error() {}
    },
    Replicant: (name: string) => (replicants[name] ??= {}),
    listenFor: (name: string, listener: (typeof listeners)[string]) => (listeners[name] = listener),
  };
  const teams = { reloadSheet: async () => {}, withNames: <T>(tournament: T) => tournament };
  setupWaves(nodecg as unknown as NodeCG, {} as StationStore, teams, [1]);
  return {
    replicants,
    fetch: async () => {
      const count = requests.length;
      const result = new Promise<string | null>((resolve) => listeners.fetchTournament(null, resolve));
      await vi.waitFor(() => expect(requests).toHaveLength(count + 1));
      return { ...requests[count], result };
    },
    blockIds: () => (replicants.tournament.value as FetchResult['tournament'] | undefined)?.blocks.map((block) => block.id),
  };
}

beforeEach(() => {
  requests.length = 0;
});

describe('重ねて始まった start.gg の取得', () => {
  it('先に始めた取得が遅れて終わっても、新しい結果を上書きしない', async () => {
    const { fetch, blockIds } = setup();
    const first = await fetch();
    const second = await fetch();
    second.finish('新');
    expect(await second.result).toBeNull();
    first.finish('古');
    expect(await first.result).toContain('反映済み');
    expect(blockIds()).toEqual(['新']);
  });

  it('あとから始めた取得が失敗しても、先に始めた取得の結果を使う', async () => {
    const { fetch, blockIds } = setup();
    const first = await fetch();
    const second = await fetch();
    second.fail(new Error('通信エラー'));
    expect(await second.result).toBe('通信エラー');
    first.finish('先');
    expect(await first.result).toBeNull();
    expect(blockIds()).toEqual(['先']);
  });

  it('取得の途中で URL が変わったら、前の URL の結果を使わない', async () => {
    const { fetch, blockIds, replicants } = setup();
    const first = await fetch();
    replicants.settings.value = { ...DEFAULT_SETTINGS, startggUrl: eventUrl('b') };
    first.finish('前の大会');
    expect(await first.result).toContain('URL が変わった');
    expect(blockIds()).toBeUndefined();
  });
});
