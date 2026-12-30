import { useSyncExternalStore } from 'react';
import { remainingSeconds } from '@/domain/countdown';

const INTERVAL_MS = 500;

function subscribe(onTick: () => void) {
  const id = setInterval(onTick, INTERVAL_MS);
  return () => clearInterval(id);
}

export function useRemainingSeconds(advanceAt: number | null | undefined): number | null {
  return useSyncExternalStore(subscribe, () => remainingSeconds(advanceAt, Date.now()));
}
