export function summarizeLatency(samples) {
  if (samples.length === 0) return { average: '-', max: '-' };
  const total = samples.reduce((sum, ms) => sum + ms, 0);
  return { average: String(Math.round(total / samples.length)), max: String(Math.round(Math.max(...samples))) };
}
