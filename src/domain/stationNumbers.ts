export function streamStations(count: number): number[] {
  return Array.from({ length: count }, (_, i) => i * 2 + 1);
}
