import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { untilDisconnected } from './untilDisconnected';

const socket = new EventEmitter();

beforeEach(() => {
  vi.stubGlobal('window', { socket });
});

afterEach(() => {
  expect(socket.listenerCount('disconnect')).toBe(0);
  vi.unstubAllGlobals();
});

it('返事が届けば、そのまま返す', async () => {
  await expect(untilDisconnected(Promise.resolve('結果'))).resolves.toBe('結果');
  await expect(untilDisconnected(Promise.reject(new Error('断られた')))).rejects.toThrow('断られた');
});

it('返事を待つ間に切断したら、待つのをやめる', async () => {
  const waiting = untilDisconnected(new Promise(() => {}));
  socket.emit('disconnect');
  await expect(waiting).rejects.toThrow('接続が切れました');
});
