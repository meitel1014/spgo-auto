import { z } from 'zod';
import type { Team } from '../schemas';
import { PLAYER_SLOTS } from './teamEdits';

type Schema<T> = z.ZodType<T, z.ZodTypeDef, unknown>;

const withoutNulls = <T>(items: (T | null)[] | null | undefined): T[] =>
  (items ?? []).flatMap((item) => (item === null ? [] : [item]));

export function nodeList<T>(node: Schema<T>): Schema<T[]> {
  return z
    .object({ nodes: z.array(node.nullable()).nullable() })
    .nullable()
    .transform((list) => withoutNulls<T>(list?.nodes));
}

export function pagedNodes<T>(node: Schema<T>): Schema<{ totalPages: number; nodes: T[] }> {
  return z
    .object({
      pageInfo: z.object({ totalPages: z.number().int().nullable() }).nullable(),
      nodes: z.array(node.nullable()).nullable(),
    })
    .transform(({ pageInfo, nodes }) => ({ totalPages: pageInfo?.totalPages ?? 1, nodes: withoutNulls<T>(nodes) }));
}

export const rawEntrantSchema = z.object({
  id: z.coerce.string(),
  name: z.string(),
  participants: z.array(z.object({ gamerTag: z.string().nullable() })).nullable(),
});

export type RawEntrant = z.infer<typeof rawEntrantSchema>;

export function teamFromEntrant(entrant: RawEntrant): Team {
  const startggPlayers = (entrant.participants ?? []).map((participant) => participant.gamerTag ?? '');
  return {
    id: entrant.id,
    name: entrant.name,
    players: startggPlayers.slice(0, PLAYER_SLOTS),
    startggName: entrant.name,
    startggPlayers,
    match: 'none',
  };
}

const failureSchema = z.object({
  message: z.string().optional().catch(undefined),
  errors: z.array(z.object({ message: z.string().optional() })).optional().catch(undefined),
});

export function readStartggResponse<T>(status: number, body: unknown, schema: Schema<T>): T {
  const failure = failureSchema.safeParse(body).data;
  const message = failure?.message ?? '';
  if (status === 429) throw new Error('start.gg の回数制限に達しました。1 分ほど待って再取得してください');
  if (status === 401 || status === 403 || /authentication token/i.test(message)) {
    throw new Error('start.gg のトークンが無効です。環境変数 STARTGG_PAT か data/credentials/startgg-pat を確かめてください');
  }
  if (status < 200 || status >= 300) throw new Error(`start.gg が HTTP ${status} を返しました${message && `(${message})`}`);
  if (failure?.errors?.length) throw new Error(`start.gg のエラー: ${failure.errors[0].message ?? '不明'}`);
  const parsed = z.object({ data: schema }).safeParse(body);
  if (!parsed.success) {
    const place = parsed.error.issues[0].path.slice(1).join('.') || '応答の全体';
    throw new Error(`start.gg の応答を読み取れません(場所: ${place})`, { cause: parsed.error });
  }
  return parsed.data.data as T;
}
