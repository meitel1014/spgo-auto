import { describe, expect, it } from 'vitest';
import { createTurns, joinLatest } from './latest';

function controlled() {
  const calls: { finish: (value: string) => void; fail: (error: Error) => void }[] = [];
  const saved: string[] = [];
  const run = joinLatest(async (isLatest) => {
    const value = await new Promise<string>((resolve, reject) => calls.push({ finish: resolve, fail: reject }));
    if (isLatest()) saved.push(value);
  });
  return { calls, saved, run };
}

describe('createTurns', () => {
  it('始めた順に終われば、どちらの結果も使う', () => {
    const begin = createTurns();
    const first = begin();
    const second = begin();
    expect(first()).toBe(true);
    expect(second()).toBe(true);
  });

  it('あとから始めた処理の結果を使ったあとは、先に始めた処理の結果を使わない', () => {
    const begin = createTurns();
    const first = begin();
    const second = begin();
    expect(second()).toBe(true);
    expect(first()).toBe(false);
  });

  it('あとから始めた処理が失敗しても、先に始めた処理の結果は使える', () => {
    const begin = createTurns();
    const first = begin();
    begin();
    expect(first()).toBe(true);
  });
});

describe('joinLatest', () => {
  it('先に始めた処理が後から終わっても、新しい処理の結果を上書きしない', async () => {
    const { calls, saved, run } = controlled();
    const first = run();
    const second = run();
    calls[1].finish('新');
    await second;
    calls[0].finish('古');
    await first;
    expect(saved).toEqual(['新']);
  });

  it('追い越された呼び出しは、新しい処理が終わるまで待つ', async () => {
    const { calls, saved, run } = controlled();
    const first = run().then(() => [...saved]);
    run();
    calls[0].finish('古');
    await new Promise((resolve) => setTimeout(resolve));
    calls[1].finish('新');
    expect(await first).toEqual(['新']);
  });

  it('追い越された処理の失敗は伝えず、新しい処理の失敗を伝える', async () => {
    const { calls, run } = controlled();
    const first = run();
    const second = run();
    calls[0].fail(new Error('古い失敗'));
    calls[1].fail(new Error('新しい失敗'));
    await expect(first).rejects.toThrow('新しい失敗');
    await expect(second).rejects.toThrow('新しい失敗');
  });
});
