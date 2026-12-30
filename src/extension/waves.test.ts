import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBlock, makeTournament } from '../domain/testFixtures';
import { DEFAULT_SETTINGS, EMPTY_SHEET_DATA } from '../schemas';
import type { SheetData, SheetTeam, Tournament } from '../schemas';
import type { FetchResult } from './startgg';
import type { StationStore } from './stations';
import { setupTeams } from './teams';
import { createTestNodecg } from './testNodecg';
import { setupWaves } from './waves';

const requests: { finish: (blockId: string) => void; fail: (error: Error) => void }[] = [];
const sheet: { load: () => Promise<{ teams: SheetTeam[]; columns: NonNullable<SheetData['columns']> }> } = {
  load: () => Promise.reject(new Error('未設定')),
};

vi.mock('./startgg', () => ({
  fetchTournament: () =>
    new Promise<FetchResult>((resolve, reject) => {
      const finish = (blockId: string) =>
        resolve({ tournament: makeTournament([makeBlock(blockId, 4)]), finals: { ok: true, sets: [], skipped: 0 }, seededBlocks: 0, emptyBlocks: [] });
      requests.push({ finish, fail: reject });
    }),
}));
vi.mock('./sheets', () => ({ loadSheetTeams: () => sheet.load() }));

const eventUrl = (name: string) => `https://www.start.gg/tournament/${name}/event/e`;
const settingsFor = (name: string) => ({ ...DEFAULT_SETTINGS, startggUrl: eventUrl(name), sheet: { url: 'https://docs.google.com/spreadsheets/d/x', sheetTitle: '' } });

function serveSheet(leader: string) {
  sheet.load = async () => ({
    teams: [{ row: 2, name: 'チーム保存済み-1', players: [leader, 'ろ', 'は', 'に'] }],
    columns: { team: 'チーム名', players: ['1', '2', '3', '4'] },
  });
}

function setup() {
  const app = createTestNodecg({
    settings: settingsFor('a'),
    sheetData: EMPTY_SHEET_DATA,
    tournament: makeTournament([makeBlock('保存済み', 4)]),
  });
  const store = {} as StationStore;
  setupWaves(app.nodecg, store, setupTeams(app.nodecg, store), [1]);
  return {
    ...app,
    fetch: async () => {
      const count = requests.length;
      const result = app.send('fetchTournament');
      await vi.waitFor(() => expect(requests).toHaveLength(count + 1));
      return { ...requests[count], result };
    },
    blockIds: () => app.valueOf<Tournament>('tournament').blocks.map((block) => block.id),
    leaderOnAir: () => app.valueOf<Tournament>('tournament').teams['保存済み-1'].players[0],
  };
}

beforeEach(() => {
  requests.length = 0;
  serveSheet('い');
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
    const { fetch, blockIds, setValue } = setup();
    const first = await fetch();
    setValue('settings', settingsFor('b'));
    first.finish('前の大会');
    expect(await first.result).toContain('URL が変わった');
    expect(blockIds()).toEqual(['保存済み']);
  });

  it('取得した結果を使わないときも、読み直したシートの名前は表示に反映する', async () => {
    const { fetch, leaderOnAir, setValue } = setup();
    const first = await fetch();
    setValue('settings', settingsFor('b'));
    serveSheet('直した名前');
    first.finish('前の大会');
    await first.result;
    expect(leaderOnAir()).toBe('直した名前');
  });
});

describe('シートの読み込みの失敗', () => {
  it('理由は sheetData に残し、次の読み込みに成功したら消す', async () => {
    const { fetch, send, valueOf } = setup();
    sheet.load = () => Promise.reject(new Error('シートが見つかりません'));
    expect(await send('reloadSheet')).toBeNull();
    expect(valueOf<SheetData>('sheetData').error).toBe('シートが見つかりません');
    serveSheet('い');
    const fetching = await fetch();
    fetching.finish('新');
    await fetching.result;
    expect(valueOf<SheetData>('sheetData').error).toBeNull();
  });
});
