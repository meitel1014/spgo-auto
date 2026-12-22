import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { mapGroup, rawGroupSchema } from '../domain/startggMapping';
import type { Block, Team, Tournament } from '../schemas';

const ENDPOINT = 'https://api.start.gg/gql/alpha';
const TOKEN_PATH = path.resolve(process.cwd(), 'data/credentials/startgg-pat');
const GROUPS_PER_PAGE = 12;
const REQUEST_GAP_MS = 400;
const TIMEOUT_MS = 20_000;

const EVENT_QUERY = `
query Event($slug: String!) {
  tournament(slug: $slug) {
    name
    events { slug phases { id name phaseOrder bracketType } }
  }
}`;

const GROUPS_QUERY = `
query Groups($phaseId: ID!, $page: Int!, $perPage: Int!) {
  phase(id: $phaseId) {
    phaseGroups(query: { page: $page, perPage: $perPage }) {
      pageInfo { totalPages }
      nodes {
        id
        displayIdentifier
        wave { identifier }
        seeds(query: { page: 1, perPage: 8 }) {
          nodes { groupSeedNum entrant { id name participants { gamerTag } } }
        }
        sets(page: 1, perPage: 10) {
          nodes { identifier round slots { slotIndex seed { groupSeedNum } } }
        }
      }
    }
  }
}`;

const eventResponseSchema = z.object({
  tournament: z
    .object({
      name: z.string(),
      events: z.array(
        z.object({
          slug: z.string(),
          phases: z.array(
            z.object({
              id: z.coerce.string(),
              name: z.string(),
              phaseOrder: z.number(),
              bracketType: z.string().nullable(),
            }),
          ),
        }),
      ),
    })
    .nullable(),
});

const groupsResponseSchema = z.object({
  phase: z.object({
    phaseGroups: z.object({
      pageInfo: z.object({ totalPages: z.number().int() }),
      nodes: z.array(rawGroupSchema),
    }),
  }),
});

function readToken(): string {
  const fromEnv = process.env.STARTGG_PAT?.trim();
  if (fromEnv) return fromEnv;
  if (!fs.existsSync(TOKEN_PATH)) {
    throw new Error('start.gg のトークンがありません(環境変数 STARTGG_PAT か data/credentials/startgg-pat)');
  }
  return fs.readFileSync(TOKEN_PATH, 'utf-8').trim();
}

async function request<T>(token: string, query: string, variables: object, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 429) throw new Error('start.gg の回数制限に達しました。1 分ほど待って再取得してください');
  if (response.status === 401 || response.status === 403) throw new Error('start.gg のトークンが無効です');
  if (!response.ok) throw new Error(`start.gg が HTTP ${response.status} を返しました`);
  const body = (await response.json()) as { data?: unknown; errors?: { message?: string }[] };
  if (body.errors?.length) throw new Error(`start.gg のエラー: ${body.errors[0].message ?? '不明'}`);
  return schema.parse(body.data);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type FetchResult = { tournament: Tournament; fallbackBlocks: number };

export async function fetchTournament(config: { tournamentSlug: string; eventSlug: string }): Promise<FetchResult> {
  const token = readToken();
  const { tournament } = await request(token, EVENT_QUERY, { slug: config.tournamentSlug }, eventResponseSchema);
  if (!tournament) throw new Error(`大会 ${config.tournamentSlug} が見つかりません`);
  const event = tournament.events.find((e) => e.slug.endsWith(`/event/${config.eventSlug}`));
  if (!event) throw new Error(`イベント ${config.eventSlug} が見つかりません`);
  const phase = [...event.phases]
    .sort((a, b) => a.phaseOrder - b.phaseOrder)
    .find((p) => p.bracketType === 'ROUND_ROBIN');
  if (!phase) throw new Error('総当たりのフェーズが見つかりません');

  const teams: Record<string, Team> = {};
  const blocks: Block[] = [];
  let fallbackBlocks = 0;
  for (let page = 1, totalPages = 1; page <= totalPages; page++) {
    if (page > 1) await sleep(REQUEST_GAP_MS);
    const { phase: data } = await request(
      token,
      GROUPS_QUERY,
      { phaseId: phase.id, page, perPage: GROUPS_PER_PAGE },
      groupsResponseSchema,
    );
    totalPages = data.phaseGroups.pageInfo.totalPages;
    for (const group of data.phaseGroups.nodes) {
      const mapped = mapGroup(group);
      blocks.push(mapped.block);
      for (const team of mapped.teams) teams[team.id] = team;
      if (!mapped.cardsFromSets) fallbackBlocks++;
    }
  }
  return { tournament: { teams, blocks, fetchedAt: Date.now() }, fallbackBlocks };
}
