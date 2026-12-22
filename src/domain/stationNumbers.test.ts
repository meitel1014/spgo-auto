import { describe, expect, it } from 'vitest';
import { streamStations } from './stationNumbers';

describe('streamStations', () => {
  it('配信する Station は奇数番号で、数のぶんだけ並ぶ', () => {
    expect(streamStations(4)).toEqual([1, 3, 5, 7]);
    expect(streamStations(16).at(-1)).toBe(31);
    expect(streamStations(1)).toEqual([1]);
  });
});
