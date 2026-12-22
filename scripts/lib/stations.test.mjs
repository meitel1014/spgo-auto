import { describe, expect, it } from 'vitest';
import { parseStations, streamStations } from './stations.mjs';

describe('streamStations', () => {
  it('配信する Station は奇数番号', () => {
    expect(streamStations(3)).toEqual([1, 3, 5]);
  });
});

describe('parseStations', () => {
  it('範囲は、その中の奇数番号だけに展開する', () => {
    expect(parseStations('1-8')).toEqual([1, 3, 5, 7]);
    expect(parseStations('5-31')).toHaveLength(14);
  });

  it('個別の指定とカンマ区切りを受け付ける', () => {
    expect(parseStations('1,3,9')).toEqual([1, 3, 9]);
    expect(parseStations('1-3,11')).toEqual([1, 3, 11]);
  });

  it('読み取れない指定はエラーにする', () => {
    expect(() => parseStations('a-b')).toThrow('Station');
    expect(() => parseStations('5-1')).toThrow('Station');
  });
});
