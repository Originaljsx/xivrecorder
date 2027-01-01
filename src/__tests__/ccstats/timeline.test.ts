import type { Match, MatchTimeline } from 'ccstats/types';

import { filteredEvents } from 'ccstats/stats/Timeline';
import { DEFAULT_VIEW } from 'ccstats/stats/view';
import { shortName } from 'ccstats/stats/match';

it('uses the filters for the small timeline, but not the search', () => {
  const match = {
    id: '1',
    winner: 'Astra',
    matchStart: 1_000,
    matchEnd: 200_000,
    teams: { Astra: { players: [] }, Umbra: { players: [] } },
  } as unknown as Match;
  const timeline = {
    limitBreaks: [],
    kills: [],
    mapEvents: [],
    teamMidProgress: {},
  } as unknown as MatchTimeline;
  const times = (view: typeof DEFAULT_VIEW) =>
    filteredEvents({ match, timeline, log: null, view }).map((e) => e.t);

  expect(times({ ...DEFAULT_VIEW, search: 'nobody' })).toEqual([
    21_000, 200_000,
  ]);
  const events = { ...DEFAULT_VIEW.events, map: false };
  expect(times({ ...DEFAULT_VIEW, events })).toEqual([]);
});

it('shortens names', () => {
  expect(shortName('Alice Aa')).toBe('Alice A.');
  expect(shortName('Alice')).toBe('Alice');
});
