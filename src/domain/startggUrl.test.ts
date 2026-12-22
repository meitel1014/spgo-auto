import { describe, expect, it } from 'vitest';
import { parseStartggUrl, selectEvent } from './startggUrl';

describe('parseStartggUrl', () => {
  it('イベントのページの URL から大会とイベントを読み取る', () => {
    expect(parseStartggUrl('https://www.start.gg/tournament/splashgo-14/event/turf-war')).toEqual({
      tournamentSlug: 'splashgo-14',
      eventSlug: 'turf-war',
    });
    expect(parseStartggUrl(' start.gg/tournament/splashgo-14/event/turf-war/brackets/2339429/3112879?x=1 ')).toEqual({
      tournamentSlug: 'splashgo-14',
      eventSlug: 'turf-war',
    });
  });

  it('大会のページの URL では、イベントを未指定にする', () => {
    expect(parseStartggUrl('https://www.start.gg/tournament/splashgo-14/events')).toEqual({
      tournamentSlug: 'splashgo-14',
      eventSlug: null,
    });
    expect(parseStartggUrl('https://www.start.gg/tournament/splashgo-12/details')).toEqual({
      tournamentSlug: 'splashgo-12',
      eventSlug: null,
    });
    expect(parseStartggUrl('tournament/splashgo-12')).toEqual({ tournamentSlug: 'splashgo-12', eventSlug: null });
  });

  it('大会を読み取れない入力はエラーにする', () => {
    expect(() => parseStartggUrl('https://www.start.gg/')).toThrow('URL');
    expect(() => parseStartggUrl('splashgo-14')).toThrow('URL');
  });
});

describe('selectEvent', () => {
  const turf = { slug: 'tournament/t/event/turf-war' };
  const zones = { slug: 'tournament/t/event/splat-zones' };

  it('指定したイベントを選ぶ', () => {
    expect(selectEvent([turf, zones], 'splat-zones')).toBe(zones);
  });

  it('未指定でイベントが 1 つなら、それを選ぶ', () => {
    expect(selectEvent([turf], null)).toBe(turf);
  });

  it('未指定でイベントが複数あれば、イベントの URL を並べてエラーにする', () => {
    expect(() => selectEvent([turf, zones], null)).toThrow('https://www.start.gg/tournament/t/event/splat-zones');
  });

  it('指定したイベントがなければ、あるイベントを並べてエラーにする', () => {
    expect(() => selectEvent([turf], 'ranked')).toThrow('https://www.start.gg/tournament/t/event/turf-war');
  });

  it('イベントがない大会はエラーにする', () => {
    expect(() => selectEvent([], null)).toThrow('イベントがありません');
  });
});
