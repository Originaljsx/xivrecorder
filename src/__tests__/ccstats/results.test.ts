import { pointAt, type LogMatch } from 'pvp-log';
import {
  resultsOf,
  withCrystal,
  withCrystalOf,
  withKits,
  type GameResults,
} from 'ccstats/data/results';

const START = Date.parse('2026-12-31T06:00:00Z');
const names = ['Alice Aa', 'Bob Bb'];
const rank = { tier: 0, riser: 0, stars: 0, credit: 0 };
const match = {
  start: START,
  end: START + 300_000,
  players: names.map((name, i) => ({ id: `${i}`, name })),
  stats: {
    0: { scores: { damageDealt: 500_000 } },
    1: { scores: { damageDealt: 700_000 } },
  },
} as unknown as LogMatch;
const results = (seen: number, damage: number[], duration = 300) =>
  ({
    seen: START + seen * 1000,
    duration,
    before: rank,
    after: rank,
    result: 1,
    progress: [1000, 0],
    players: names.map((name, i) => ({ name, damageDealt: damage[i] })),
  }) as GameResults;

test('finds the results, also if the clock is minutes off', () => {
  const right = results(460, [501_000, 699_000]);
  const rematch = results(300, [300_000, 900_000]);
  expect(resultsOf(match, [rematch, right])).toBe(right);
  expect(resultsOf(match, [rematch])).toBeUndefined();
  expect(
    resultsOf(match, [results(460, [500_000, 700_000], 200)]),
  ).toBeUndefined();
});

test('puts kits where the player was, and only the ones of this match', () => {
  const pos = [0, 10, 20, 0, 0, 1000, 14, 20, 0, 0];
  const log = {
    ...match,
    arenaLog: { events: [], markers: [], specials: [] },
    replay: { t0: START, actors: [{ id: '10000001', kind: 'player', pos }] },
  } as unknown as LogMatch;
  const kits = [
    { kit: '10000001', t: START - 9000 },
    { kit: '10000001', t: START + 500 },
  ];
  expect(withKits(log, kits).arenaLog.pickups).toEqual([
    { player: '10000001', t: START + 500, x: 12, y: 20 },
  ]);
  expect(withKits(log, []).arenaLog.pickups).toBeUndefined();
});

const way = (...percents: number[]) =>
  percents.flatMap((p, i) => {
    const { x, y } = pointAt('CloudNine', p);
    return [START + 30_000 + i * 1000, x, y, 2, 1];
  });
const seen = (crystal: number[], start = START) => ({
  crystal,
  start,
  end: start + 300_000,
  progress: [[START + 31_000, 0, 50]] as [number, number, number][],
  checkpoint: [],
});
const log = {
  ...match,
  arena: 'CloudNine',
  replay: {
    t0: START - 1000,
    actors: [{ id: '4', kind: 'crystal', pos: [] }],
  },
} as unknown as LogMatch;

test('puts in the crystal from the game, if it has its whole way', () => {
  const { replay, progress } = withCrystal(log, [seen(way(3, 6))]);
  expect(replay?.actors[0]?.pos.slice(0, 11)).toEqual([
    0, 0, 0, 2, 1, 31_000, 3.6, 0, 2, 1, 32_000,
  ]);
  expect(progress?.furthest.Astra).toEqual([{ t: START + 31_000, p: 5 }]);
  expect(withCrystal(log, [seen(way(3, 30))])).toBe(log);
  expect(withCrystal(log, [seen(way(20, 23))])).toBe(log);
  expect(withCrystal(log, [seen(way(3), START - 600_000)])).toBe(log);
});

test('a newer reading of the log keeps it', () => {
  const timeline = { crystalPosition: [{ t: 1, p: 3 }] };
  const before = {
    replay: withCrystal(log, [seen(way(3))]).replay,
    timeline,
  } as unknown as Parameters<typeof withCrystalOf>[1];
  const next = {
    replay: { ...log.replay, t0: START - 500 },
    timeline: { crystalPosition: [] },
  } as unknown as typeof before;
  const { replay, timeline: shown } = withCrystalOf(next, before);
  expect(replay?.actors[0]?.pos[5]).toBe(30_500);
  expect(shown?.crystalPosition).toEqual(timeline.crystalPosition);
});
