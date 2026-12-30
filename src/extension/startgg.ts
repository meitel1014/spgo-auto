import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { compareSets, mapFinalSet, rawFinalSetSchema } from '../domain/finals';
import { mapGroup, rawGroupSchema } from '../domain/startggMapping';
import { nodeList, pagedNodes, readStartggResponse, teamFromEntrant } from '../domain/startggResponse';
import { selectEvent, type StartggTarget } from '../domain/startggUrl';
import type { Block, FinalSet, FinalsPhase, Team, Tournament } from '../schemas';
import { messageOf } from './errors';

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
        sets(page: 1, perPage: 28) {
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
        station { number }
        stream { streamName }
        slots { slotIndex entrant { id name participants { gamerTag } } }
      }
    }
  }
}`;

const finalGroupsResponseSchema = z.object({
  phase: z.object({ phaseGroups: nodeList(z.object({ id: z.coerce.string() })) }),
});

const finalSetsResponseSchema = z.object({
  phaseGroup: z.object({ sets: pagedNodes(rawFinalSetSchema).nullable() }),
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
  phase: z.object({ phaseGroups: pagedNodes(rawGroupSchema) }),
});

function readToken(): string {
  const fromEnv = process.env.STARTGG_PAT?.trim();
  if (!fromEnv && !fs.existsSync(TOKEN_PATH)) {
    throw new Error('start.gg のトークンがありません(環境変数 STARTGG_PAT か data/credentials/startgg-pat)');
  }
  const token = fromEnv || fs.readFileSync(TOKEN_PATH, 'utf-8').trim();
  // fetch は使えない文字を含むヘッダーを、値ごとエラーの文言に載せる
  if (!/^[\x21-\x7e]+$/.test(token)) {
    throw new Error('start.gg のトークンに使えない文字(空白、改行、全角文字など)が入っています。環境変数 STARTGG_PAT か data/credentials/startgg-pat を確かめてください');
  }
  return token;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function request<T>(
  token: string,
  query: string,
  variables: object,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<T> {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return readStartggResponse(response.status, parseJson(await response.text()), schema);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type FinalsResult = { ok: true; sets: FinalSet[]; skipped: number } | { ok: false; error: string; cause: unknown };

export type FetchResult = {
  tournament: Tournament;
  finals: FinalsResult;
  seededBlocks: number;
  emptyBlocks: string[];
};

async function fetchFinals(token: string, phases: FinalsPhase[]) {
  const sets: FinalSet[] = [];
  const teams: Record<string, Team> = {};
  let skipped = 0;
  for (const phase of phases) {
    await sleep(REQUEST_GAP_MS);
    const groups = await request(token, FINAL_GROUPS_QUERY, { phaseId: phase.id }, finalGroupsResponseSchema);
    for (const { id: groupId } of groups.phase.phaseGroups) {
      for (let page = 1, totalPages = 1; page <= totalPages; page++) {
        await sleep(REQUEST_GAP_MS);
        const { phaseGroup } = await request(
          token,
          FINAL_SETS_QUERY,
          { groupId, page, perPage: FINAL_SETS_PER_PAGE },
          finalSetsResponseSchema,
        );
        totalPages = phaseGroup.sets?.totalPages ?? 1;
        for (const raw of phaseGroup.sets?.nodes ?? []) {
          const mapped = mapFinalSet(raw, groupId, phase);
          if (!mapped) {
            skipped++;
            continue;
          }
          sets.push(mapped.set);
          for (const entrant of mapped.entrants) teams[entrant.id] = teamFromEntrant(entrant);
        }
      }
    }
  }
  return { sets: sets.sort(compareSets), teams, skipped };
}

export async function fetchTournament(target: StartggTarget): Promise<FetchResult> {
  const token = readToken();
  const { tournament } = await request(token, EVENT_QUERY, { slug: target.tournamentSlug }, eventResponseSchema);
  if (!tournament) throw new Error(`大会 ${target.tournamentSlug} が見つかりません`);
  const event = selectEvent(tournament.events, target.eventSlug);
  const phases = [...event.phases].sort((a, b) => a.phaseOrder - b.phaseOrder);
  const phase = phases.find((p) => p.bracketType === 'ROUND_ROBIN');
  if (!phase) throw new Error('総当たりのフェーズが見つかりません');

  const teams: Record<string, Team> = {};
  const blocks: Block[] = [];
  const emptyBlocks: string[] = [];
  let seededBlocks = 0;
  for (let page = 1, totalPages = 1; page <= totalPages; page++) {
    if (page > 1) await sleep(REQUEST_GAP_MS);
    const { phase: data } = await request(
      token,
      GROUPS_QUERY,
      { phaseId: phase.id, page, perPage: GROUPS_PER_PAGE },
      groupsResponseSchema,
    );
    totalPages = data.phaseGroups.totalPages;
    for (const group of data.phaseGroups.nodes) {
      const mapped = mapGroup(group);
      blocks.push(mapped.block);
      for (const team of mapped.teams) teams[team.id] = team;
      if (mapped.cardSource === 'seeds') seededBlocks++;
      if (mapped.cardSource === 'none') emptyBlocks.push(mapped.block.name);
    }
  }

  const finalsPhases = phases
    .filter((p) => p.bracketType === 'SINGLE_ELIMINATION')
    .map(({ id, name, phaseOrder }) => ({ id, name, order: phaseOrder }));
  const finals = await fetchFinals(token, finalsPhases).then(
    ({ sets, teams: finalists, skipped }): FinalsResult => {
      for (const team of Object.values(finalists)) teams[team.id] ??= team;
      return { ok: true, sets, skipped };
    },
    (error: unknown): FinalsResult => ({ ok: false, error: messageOf(error), cause: error }),
  );
  return { tournament: { teams, blocks, fetchedAt: Date.now() }, finals, seededBlocks, emptyBlocks };
}
