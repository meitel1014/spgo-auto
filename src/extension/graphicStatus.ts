import { z } from 'zod';
import type { NodeCG } from './nodecg';

const heartbeatSchema = z.object({ table: z.number().int().min(1) });
const TIMEOUT_MS = 15_000;
const CHECK_INTERVAL_MS = 3000;

export function setupGraphicStatus(nodecg: NodeCG, tableCount: number) {
  const status = nodecg.Replicant('graphicStatus', { persistent: false });
  const lastSeen = new Map<number, number>();

  const publish = () => {
    const now = Date.now();
    const next: Record<string, boolean> = {};
    let changed = false;
    for (let table = 1; table <= tableCount; table++) {
      const connected = now - (lastSeen.get(table) ?? 0) < TIMEOUT_MS;
      next[String(table)] = connected;
      if (status.value?.[String(table)] !== connected) changed = true;
    }
    if (changed) status.value = next;
  };

  nodecg.listenFor('graphicHeartbeat', (data) => {
    const parsed = heartbeatSchema.safeParse(data);
    if (!parsed.success || parsed.data.table > tableCount) return;
    lastSeen.set(parsed.data.table, Date.now());
    publish();
  });

  publish();
  setInterval(publish, CHECK_INTERVAL_MS);
}
