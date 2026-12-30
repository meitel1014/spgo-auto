import { describe, expect, it } from 'vitest';
import { remainingSeconds } from './countdown';

describe('remainingSeconds', () => {
  it('残り時間を秒に切り上げ、過ぎたら 0 にする', () => {
    expect(remainingSeconds(61_000, 1_000)).toBe(60);
    expect(remainingSeconds(61_000, 1_001)).toBe(60);
    expect(remainingSeconds(61_000, 60_500)).toBe(1);
    expect(remainingSeconds(61_000, 90_000)).toBe(0);
  });

  it('自動進行を待っていなければ null にする', () => {
    expect(remainingSeconds(null, 1_000)).toBeNull();
    expect(remainingSeconds(undefined, 1_000)).toBeNull();
  });
});
