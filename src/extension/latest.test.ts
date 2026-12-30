import { describe, expect, it } from 'vitest';
import { joinLatest } from './latest';

function controlled() {
  const calls: { finish: (value: string) => void; fail: (error: Error) => void }[] = [];
  const saved: string[] = [];
  const run = joinLatest(async (isLatest) => {
    const value = await new Promise<string>((resolve, reject) => calls.push({ finish: resolve, fail: reject }));
    if (isLatest()) saved.push(value);
  });
  return { calls, saved, run };
}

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
