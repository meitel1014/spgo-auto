import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchTournament } from './startgg';

type Handler = (variables: Record<string, unknown>) => unknown;

const entrant = (id: number, players = 4) => ({
  id,
  name: `チーム${id}`,
  participants: Array.from({ length: players }, (_, i) => ({ gamerTag: `${id}-${i + 1}` })),
});

const group = (id: number, teamCount: number) => ({
  id,
  displayIdentifier: String(id),
  wave: null,
  seeds: { nodes: Array.from({ length: teamCount }, (_, i) => ({ groupSeedNum: i + 1, entrant: entrant(id * 10 + i + 1) })) },
  sets: { nodes: [] },
});

const finalSet = (identifier: string, extra = {}) => ({
  identifier,
  round: 1,
  fullRoundText: 'Round 1',
  station: { number: 101 },
  stream: null,
  slots: [{ slotIndex: 0, entrant: entrant(901, 5) }, { slotIndex: 1, entrant: null }],
  ...extra,
});

const phases = [
  { id: 1, name: '予選', phaseOrder: 1, bracketType: 'ROUND_ROBIN' },
  { id: 2, name: '決勝', phaseOrder: 2, bracketType: 'SINGLE_ELIMINATION' },
];

const page = (nodes: unknown, totalPages = 1) => ({ pageInfo: { totalPages }, nodes });

function serve(overrides: Record<string, Handler> = {}) {
  const handlers: Record<string, Handler> = {
    Event: () => ({ tournament: { name: 'テスト大会', events: [{ slug: 'tournament/t/event/e', phases }] } }),
    Groups: () => ({ phase: { phaseGroups: page([group(1, 4), group(2, 3)]) } }),
    FinalGroups: () => ({ phase: { phaseGroups: { nodes: [{ id: 20 }] } } }),
    FinalSets: () => ({ phaseGroup: { sets: page([finalSet('A')]) } }),
    ...overrides,
  };
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const { query, variables } = JSON.parse(init.body) as { query: string; variables: Record<string, unknown> };
    const name = /query (\w+)/.exec(query)![1];
    return new Response(JSON.stringify({ data: handlers[name](variables) }), { status: 200 });
  });
}

async function run() {
  const result = fetchTournament({ tournamentSlug: 't', eventSlug: 'e' });
  result.catch(() => undefined);
  await vi.runAllTimersAsync();
  return result;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('STARTGG_PAT', 'test-token');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('fetchTournament', () => {
  it('予選のブロックと決勝の試合を読み、決勝だけに出るチームも選手 4 人で加える', async () => {
    serve();
    const { tournament, finals } = await run();
    expect(tournament.blocks.map((b) => b.name)).toEqual(['1', '2']);
    expect(finals).toMatchObject({ ok: true, skipped: 0, sets: [{ key: 'finals:20:A', phase: { id: '2', name: '決勝', order: 2 } }] });
    expect(tournament.teams['901'].players).toEqual(['901-1', '901-2', '901-3', '901-4']);
  });

  it('決勝の取得に失敗しても予選は返し、途中まで読んだ決勝のチームは混ぜない', async () => {
    serve({
      FinalGroups: () => ({ phase: { phaseGroups: { nodes: [{ id: 20 }, { id: 21 }] } } }),
      FinalSets: ({ groupId }) => {
        if (groupId === '21') throw new Error('通信エラー');
        return { phaseGroup: { sets: page([finalSet('A')]) } };
      },
    });
    const { tournament, finals } = await run();
    expect(tournament.blocks).toHaveLength(2);
    expect(finals).toMatchObject({ ok: false, error: '通信エラー' });
    expect(tournament.teams['901']).toBeUndefined();
  });

  it('決勝の一覧がまだ null でも、試合なしとして読む', async () => {
    serve({ FinalGroups: () => ({ phase: { phaseGroups: null } }) });
    expect((await run()).finals).toEqual({ ok: true, sets: [], skipped: 0 });
    serve({ FinalSets: () => ({ phaseGroup: { sets: null } }) });
    expect((await run()).finals).toEqual({ ok: true, sets: [], skipped: 0 });
  });

  it('予選のブロックの一覧が null のときは、空の大会とみなさずに失敗させる', async () => {
    serve({ Groups: () => ({ phase: { phaseGroups: null } }) });
    await expect(run()).rejects.toThrow('start.gg の応答を読み取れません');
  });

  it('ブロックも決勝の試合も、最後のページまで読む', async () => {
    serve({
      Groups: ({ page: n }) => ({ phase: { phaseGroups: page([group(Number(n), 4)], 3) } }),
      FinalSets: ({ page: n }) => ({ phaseGroup: { sets: page([finalSet('AB'[Number(n) - 1])], 2) } }),
    });
    const { tournament, finals } = await run();
    expect(tournament.blocks.map((b) => b.name)).toEqual(['1', '2', '3']);
    expect(finals).toMatchObject({ ok: true, sets: [{ identifier: 'A' }, { identifier: 'B' }] });
  });

  it.each(['dummy-old\ndummy-new', 'dummy　全角'])('トークンに使えない文字が混じっていれば、値を出さずに伝える', async (token) => {
    serve();
    vi.stubEnv('STARTGG_PAT', token);
    const error = await run().catch((e: unknown) => e as Error);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('トークンに使えない文字');
    expect((error as Error).message).not.toContain('dummy');
  });

  it('本文の受信中に切れた通信は、応答の形の問題にせず元の理由を伝える', async () => {
    const body = () => new ReadableStream({ start: (stream) => stream.error(new Error('受信中に切断')) });
    vi.stubGlobal('fetch', async () => new Response(body(), { status: 200 }));
    await expect(run()).rejects.toThrow('受信中に切断');
  });

  it('JSON ではない本文は、HTTP の番号で伝える', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>Bad Gateway</html>', { status: 502 }));
    await expect(run()).rejects.toThrow('start.gg が HTTP 502 を返しました');
  });

  it('読み飛ばした決勝の試合を数える', async () => {
    serve({ FinalSets: () => ({ phaseGroup: { sets: page([finalSet('A'), finalSet('B', { round: -1 })]) } }) });
    expect((await run()).finals).toMatchObject({ ok: true, skipped: 1 });
  });

  it('シードから組み立てたブロックと、カードを作れなかったブロックを分けて伝える', async () => {
    serve({ Groups: () => ({ phase: { phaseGroups: page([group(1, 4), group(2, 5), group(3, 3), group(4, 0)]) } }) });
    expect(await run()).toMatchObject({ seededBlocks: 2, emptyBlocks: ['2', '4'] });
  });
});
