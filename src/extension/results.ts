import { z } from 'zod';
import type { NodeCG } from './nodecg';
import type { TableStore } from './tables';
import { loadTableTokens, tokenMatches } from './tableTokens';

const bodySchema = z.object({ result: z.enum(['alpha_win', 'bravo_win']) });
const PATH_PATTERN = /^\/(\d+)\/result\/?$/;

export function setupResults(nodecg: NodeCG, store: TableStore, tableCount: number) {
  const tokens = loadTableTokens(tableCount);

  nodecg.mount('/api/tables', (req, res) => {
    const match = PATH_PATTERN.exec(req.path);
    const table = match ? Number(match[1]) : 0;
    if (table < 1 || table > tableCount) {
      res.status(404).json({ error: 'unknown table' });
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'method not allowed' });
      return;
    }
    if (!tokenMatches(tokens[String(table)], req.get('x-table-token'))) {
      res.status(401).json({ error: 'invalid token' });
      return;
    }
    const body = bodySchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'invalid result' });
      return;
    }
    const outcome = store.detect(table, body.data.result === 'alpha_win' ? 'alpha' : 'bravo');
    res.json(outcome.accepted ? { status: 'accepted' } : { status: 'ignored', reason: outcome.reason });
  });
}
