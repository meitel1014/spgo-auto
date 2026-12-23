import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { compareIdentifiers, mapFinalSet, rawFinalSetSchema, type RawEntrant } from '../domain/finals';
import { mapGroup, rawGroupSchema } from '../domain/startggMapping';
import { selectEvent, type StartggTarget } from '../domain/startggUrl';
import type { Block, FinalSet, Team, Tournament } from '../schemas';

const ENDPOINT = 'https://api.start.gg/gql/alpha';
const TOKEN_PATH = path.resolve(process.cwd(), 'data/credentials/startgg-pat');
const GROUPS_PER_PAGE = 12;
const FINAL_SETS_PER_PAGE = 20;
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

const FINAL_GROUPS_QUERY = `
query FinalGroups($phaseId: ID!) {
  phase(id: $phaseId) {
    phaseGroups(query: { page: 1, perPage: 20 }) { nodes { id } }
  }
}`;

const FINAL_SETS_QUERY = `
query FinalSets($groupId: ID!, $page: Int!, $perPage: Int!) {
  phaseGroup(id: $groupId) {
    sets(page: $page, perPage: $perPage, sortType: ROUND) {
      pageInfo { totalPages }
      nodes {
        identifier
        round
        fullRoundText
        totalGames
        station { number }
        stream { streamName }
        slots { slotIndex entrant { id name participants { gamerTag } } }
      }
    }
  }
}`;

const finalGroupsResponseSchema = z.object({
  phase: z.object({ phaseGroups: z.object({ nodes: z.array(z.object({ id: z.coerce.string() })) }) }),
});

const finalSetsResponseSchema = z.object({
  phaseGroup: z.object({
    sets: z.object({
      pageInfo: z.object({ totalPages: z.number().int() }),
      nodes: z.array(rawFinalSetSchema),
    }),
  }),
});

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

export type FetchResult = { tournament: Tournament; finals: FinalSet[]; fallbackBlocks: number };

function teamFromEntrant(entrant: RawEntrant): Team {
  const players = (entrant.participants ?? []).map((p) => p.gamerTag ?? '');
  return {
    id: entrant.id,
    name: entrant.name,
    players,
    startggName: entrant.name,
    startggPlayers: players,
    match: 'none',
  };
}

async function fetchFinals(token: string, phaseIds: string[], teams: Record<string, Team>): Promise<FinalSet[]> {
  const finals: FinalSet[] = [];
  for (const phaseId of phaseIds) {
    await sleep(REQUEST_GAP_MS);
    const groups = await request(token, FINAL_GROUPS_QUERY, { phaseId }, finalGroupsResponseSchema);
    for (const { id: groupId } of groups.phase.phaseGroups.nodes) {
      for (let page = 1, totalPages = 1; page <= totalPages; page++) {
        await sleep(REQUEST_GAP_MS);
        const { phaseGroup } = await request(
          token,
          FINAL_SETS_QUERY,
          { groupId, page, perPage: FINAL_SETS_PER_PAGE },
          finalSetsResponseSchema,
        );
        totalPages = phaseGroup.sets.pageInfo.totalPages;
        for (const raw of phaseGroup.sets.nodes) {
          const mapped = mapFinalSet(raw, groupId);
          if (!mapped) continue;
          finals.push(mapped.set);
          for (const entrant of mapped.entrants) teams[entrant.id] ??= teamFromEntrant(entrant);
        }
      }
    }
  }
  return finals.sort((a, b) => a.round - b.round || compareIdentifiers(a.identifier, b.identifier));
}

export async function fetchTournament(target: StartggTarget): Promise<FetchResult> {
  const token = readToken();
  const { tournament } = await request(token, EVENT_QUERY, { slug: target.tournamentSlug }, eventResponseSchema);
  if (!tournament) throw new Error(`大会 ${target.tournamentSlug} が見つかりません`);
  const event = selectEvent(tournament.events, target.eventSlug);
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
  const finalPhaseIds = event.phases
    .filter((p) => p.bracketType === 'SINGLE_ELIMINATION')
    .sort((a, b) => a.phaseOrder - b.phaseOrder)
    .map((p) => p.id);
  const finals = await fetchFinals(token, finalPhaseIds, teams);
  return { tournament: { teams, blocks, fetchedAt: Date.now() }, finals, fallbackBlocks };
}
