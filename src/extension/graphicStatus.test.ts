import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setupGraphicStatus } from './graphicStatus';
import { createTestNodecg } from './testNodecg';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

it('生存通知が 60 秒おきに間引かれても接続中のままにし、途絶えたら未接続にする', () => {
  const { nodecg, send, valueOf } = createTestNodecg({});
  const connected = () => valueOf<Record<string, boolean>>('graphicStatus')['1'];
  setupGraphicStatus(nodecg, [1]);
  expect(connected()).toBe(false);

  void send('graphicHeartbeat', { station: 1 });
  vi.advanceTimersByTime(65_000);
  expect(connected()).toBe(true);

  vi.advanceTimersByTime(35_000);
  expect(connected()).toBe(false);
});
