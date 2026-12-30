import { describe, expect, it } from 'vitest';
import { summarizeLatency } from './latency.mjs';

describe('summarizeLatency', () => {
  it('平均と最大をミリ秒の整数にする', () => {
    expect(summarizeLatency([4.2, 5.1, 21.9])).toEqual({ average: '10', max: '22' });
  });

  it('1 回も応答がなければ、数値の代わりに - を出す', () => {
    expect(summarizeLatency([])).toEqual({ average: '-', max: '-' });
  });
});
