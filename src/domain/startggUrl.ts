export type StartggTarget = { tournamentSlug: string; eventSlug: string | null };

const URL_PATTERN = /(?:^|\/)tournament\/([^/?#\s]+)(?:\/event\/([^/?#\s]+))?/;

export function parseStartggUrl(input: string): StartggTarget {
  const match = URL_PATTERN.exec(input.trim());
  if (!match) {
    throw new Error('start.gg の大会かイベントのページの URL を指定してください(例: https://www.start.gg/tournament/<大会>/event/<イベント>)');
  }
  return { tournamentSlug: match[1], eventSlug: match[2] ?? null };
}

export function selectEvent<T extends { slug: string }>(events: T[], eventSlug: string | null): T {
  const urls = events.map((event) => `https://www.start.gg/${event.slug}`).join(' / ');
  if (events.length === 0) throw new Error('この大会にはイベントがありません');
  if (eventSlug !== null) {
    const found = events.find((event) => event.slug.endsWith(`/event/${eventSlug}`));
    if (!found) throw new Error(`イベント ${eventSlug} が見つかりません。この大会のイベント: ${urls}`);
    return found;
  }
  if (events.length > 1) {
    throw new Error(`この大会にはイベントが複数あります。イベントのページの URL を指定してください: ${urls}`);
  }
  return events[0];
}
