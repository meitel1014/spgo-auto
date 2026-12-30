import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeBlock, makeFinalSet, makeTournament } from '../domain/testFixtures';
import type { WaveCommand, WaveSelection } from '../domain/waveCommands';
import { DEFAULT_SETTINGS, EMPTY_SHEET_DATA } from '../schemas';
import type { FinalSet, FinalsWaves, SheetData, SheetTeam, Tournament, WavePlan } from '../schemas';
import type { FetchResult } from './startgg';
import type { StationStore } from './stations';
import { setupTeams } from './teams';
import { createTestNodecg } from './testNodecg';
import { setupWaves } from './waves';

const requests: {
  finish: (blockId: string, finals?: FetchResult['finals']) => void;
  fail: (error: Error) => void;
}[] = [];
const sheet: { load: () => Promise<{ teams: SheetTeam[]; columns: NonNullable<SheetData['columns']> }> } = {
  load: () => Promise.reject(new Error('未設定')),
};

vi.mock('./startgg', () => ({
  fetchTournament: () =>
    new Promise<FetchResult>((resolve, reject) => {
      const finish = (blockId: string, finals: FetchResult['finals'] = { ok: true, sets: [], skipped: 0 }) =>
        resolve({ tournament: makeTournament([makeBlock(blockId, 4)]), finals, seededBlocks: 0, emptyBlocks: [] });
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

function setup(sets: FinalSet[] = []) {
  const app = createTestNodecg({
    settings: settingsFor('a'),
    sheetData: EMPTY_SHEET_DATA,
    tournament: makeTournament([makeBlock('保存済み', 4)]),
    finals: { sets, fetchedAt: null },
  });
  const startFinals = vi.fn<StationStore['startFinals']>();
  const store = { startFinals } as unknown as StationStore;
  setupWaves(app.nodecg, store, setupTeams(app.nodecg, store), [1]);
  return {
    ...app,
    startFinals,
    command: (command: WaveCommand) => app.send('waveCommand', command),
    addFinalsWave: async () => {
      const added = (await app.ask('waveCommand', { type: 'addFinalsWave' })) as WaveSelection;
      if (added.row !== 'finals') throw new Error('決勝の WAVE ではありません');
      return added.tab;
    },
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

describe('WAVE の追加と名前の変更', () => {
  const semifinal = makeFinalSet('BI', 5, null, { roundText: 'Semi-Final', onStream: true });
  const final = makeFinalSet('BK', 6, null, { roundText: 'Final', onStream: true, teamIds: [null, null] });
  const secondRound = makeFinalSet('AG', 2, 1);
  const sets = [secondRound, semifinal, final];

  it('追加すると、足した WAVE を指す選択を返す', async () => {
    const { ask, valueOf } = setup(sets);
    expect(await ask('waveCommand', { type: 'addWave' })).toEqual({ row: 'blocks', wave: 1 });
    const added = await ask('waveCommand', { type: 'addFinalsWave' });
    expect(added).toEqual({ row: 'finals', tab: valueOf<FinalsWaves>('finalsWaves').waves[0].id });
  });

  it('決勝に追加した WAVE を開始すると、割り当てた準決勝の試合が入り、チームが決まっていない試合は入らない', async () => {
    const { addFinalsWave, command, startFinals } = setup(sets);
    const tab = await addFinalsWave();
    expect(await command({ type: 'setFinalsSlot', tab, station: 1, slot: 0, setKey: semifinal.key })).toBeNull();
    expect(await command({ type: 'setFinalsSlot', tab, station: 1, slot: 1, setKey: final.key })).toBeNull();
    expect(await command({ type: 'startFinals', tab })).toBeNull();
    expect(startFinals.mock.calls).toEqual([
      [1, '決勝トーナメント 追加 WAVE 1', [{ key: semifinal.key, teamIds: semifinal.teamIds }]],
    ]);
  });

  it('start.gg のボタンでは、別のラウンドの試合を選べない', async () => {
    const { command, valueOf } = setup(sets);
    expect(await command({ type: 'setFinalsSlot', tab: '9:r2w0', station: 1, slot: 0, setKey: semifinal.key })).toContain('見つかりません');
    expect(await command({ type: 'setFinalsSlot', tab: '9:r2w0', station: 1, slot: 0, setKey: null })).toBeNull();
    expect(valueOf('finalsOverrides')).toEqual({ '9:r2w0': { '1': [] } });
  });

  it('別の画面で消された WAVE への操作は、何も変えずに断る', async () => {
    const { addFinalsWave, command, startFinals, valueOf } = setup(sets);
    const tab = await addFinalsWave();
    await addFinalsWave();
    expect(await command({ type: 'removeFinalsWave', id: tab })).toBeNull();
    const rest = structuredClone(valueOf<FinalsWaves>('finalsWaves'));
    expect(rest.waves).toHaveLength(1);
    const commands: WaveCommand[] = [
      { type: 'startFinals', tab },
      { type: 'setFinalsSlot', tab, station: 1, slot: 0, setKey: semifinal.key },
      { type: 'renameFinalsWave', id: tab, name: '準決勝' },
      { type: 'removeFinalsWave', id: tab },
    ];
    for (const target of commands) expect(await command(target)).toContain('見つかりません');
    expect(valueOf('finalsWaves')).toEqual(rest);
    expect(startFinals).not.toHaveBeenCalled();
  });

  it('予選でも決勝でも、同じ行にある名前には変えられない', async () => {
    const { addFinalsWave, command, valueOf } = setup(sets);
    const tab = await addFinalsWave();
    await command({ type: 'addWave' });
    expect(await command({ type: 'renameWave', wave: 1, name: '敗者復活' })).toBeNull();
    expect(await command({ type: 'renameFinalsWave', id: tab, name: '準決勝' })).toBeNull();
    expect(await command({ type: 'renameWave', wave: 0, name: '敗者復活' })).toContain('敗者復活');
    expect(await command({ type: 'renameFinalsWave', id: tab, name: '2回戦' })).toContain('2回戦');
    expect(await command({ type: 'renameWave', wave: 9, name: '午後' })).toContain('見つかりません');
    expect(valueOf<WavePlan>('wavePlan').waves.map((wave) => wave.name)).toEqual([undefined, '敗者復活']);
    expect(valueOf<FinalsWaves>('finalsWaves').waves.map((wave) => wave.name)).toEqual(['準決勝']);
  });

  it('同じ大会を取得し直すと、決勝の取得が失敗しても、追加した WAVE が残る', async () => {
    const { addFinalsWave, fetch, valueOf } = setup(sets);
    const tab = await addFinalsWave();
    const failed = await fetch();
    failed.finish('保存済み', { ok: false, error: '通信エラー', cause: new Error('通信エラー') });
    await failed.result;
    const succeeded = await fetch();
    succeeded.finish('保存済み', { ok: true, sets, skipped: 0 });
    await succeeded.result;
    expect(valueOf<FinalsWaves>('finalsWaves').waves.map((wave) => wave.id)).toEqual([tab]);
  });

  it('別の大会に切り替わったら、追加した WAVE を消す', async () => {
    const { addFinalsWave, fetch, valueOf } = setup(sets);
    await addFinalsWave();
    const switched = await fetch();
    switched.finish('別の大会', { ok: true, sets, skipped: 0 });
    await switched.result;
    expect(valueOf('finalsWaves')).toEqual({ waves: [] });
  });
});
