export function streamStations(count) {
  return Array.from({ length: count }, (_, i) => i * 2 + 1);
}

export function parseStations(spec) {
  return spec.split(',').flatMap((part) => {
    const [from, to = from] = part.split('-').map(Number);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) {
      throw new Error(`Station の指定を読み取れません: ${part}`);
    }
    if (from === to) return [from];
    return Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((station) => station % 2 === 1);
  });
}
