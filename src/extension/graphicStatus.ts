import { z } from 'zod';
import type { NodeCG } from './nodecg';

const heartbeatSchema = z.object({ station: z.number().int().min(1) });
// 映っていないページでは、ブラウザーが 5 秒おきの生存通知を約 60 秒おきに間引く
const TIMEOUT_MS = 90_000;
const CHECK_INTERVAL_MS = 3000;

export function setupGraphicStatus(nodecg: NodeCG, stations: number[]) {
  const status = nodecg.Replicant('graphicStatus', { persistent: false });
  const lastSeen = new Map<number, number>();

  const publish = () => {
    const now = Date.now();
    const next: Record<string, boolean> = {};
    let changed = false;
    for (const station of stations) {
      const connected = now - (lastSeen.get(station) ?? 0) < TIMEOUT_MS;
      next[String(station)] = connected;
      if (status.value?.[String(station)] !== connected) changed = true;
    }
    if (changed) status.value = next;
  };

  nodecg.listenFor('graphicHeartbeat', (data) => {
    const parsed = heartbeatSchema.safeParse(data);
    if (!parsed.success || !stations.includes(parsed.data.station)) return;
    lastSeen.set(parsed.data.station, Date.now());
    publish();
  });

  publish();
  setInterval(publish, CHECK_INTERVAL_MS);
}
