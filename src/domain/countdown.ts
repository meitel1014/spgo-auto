export function remainingSeconds(advanceAt: number | null | undefined, now: number): number | null {
  if (advanceAt === null || advanceAt === undefined) return null;
  return Math.max(0, Math.ceil((advanceAt - now) / 1000));
}
