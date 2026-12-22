import { z } from 'zod';
import type { NodeCG } from './nodecg';
import type { StationStore } from './stations';
import { loadStationTokens, tokenMatches } from './stationTokens';

const bodySchema = z.object({ result: z.enum(['alpha_win', 'bravo_win']) });
const PATH_PATTERN = /^\/(\d+)\/result\/?$/;

export function setupResults(nodecg: NodeCG, store: StationStore, stations: number[]) {
  const tokens = loadStationTokens(stations);

  nodecg.mount('/api/stations', (req, res) => {
    const match = PATH_PATTERN.exec(req.path);
    const station = match ? Number(match[1]) : 0;
    if (!stations.includes(station)) {
      res.status(404).json({ error: 'unknown station' });
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'method not allowed' });
      return;
    }
    if (!tokenMatches(tokens[String(station)], req.get('x-station-token'))) {
      res.status(401).json({ error: 'invalid token' });
      return;
    }
    const body = bodySchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: 'invalid result' });
      return;
    }
    const outcome = store.detect(station, body.data.result === 'alpha_win' ? 'alpha' : 'bravo');
    res.json(outcome.accepted ? { status: 'accepted' } : { status: 'ignored', reason: outcome.reason });
  });
}
