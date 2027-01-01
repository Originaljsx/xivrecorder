import { crystalProgress } from 'pvp-log/crystal';
import { fillCrystal } from 'pvp-log/crystalWay';
import type { Replay, ReplayActor } from 'pvp-log/types';

const ASTRA = '10000001';
const player = (id: string, pos: number[]): ReplayActor => ({
  id,
  name: id,
  kind: 'player',
  pos,
  vit: [0, 1, 1, 0],
  tgt: [],
});

/** Somebody walks with the crystal from 30s on, at 2.34% (2.8 yalms) a second. */
const walk = (from: number, to: number) =>
  Array.from({ length: (to - from) / 250 + 1 }, (_, i) => [
    from + i * 250,
    i * 0.702,
    0,
    0,
    0,
  ]).flat();

const replayWith = (crystal: number[], ...players: ReplayActor[]): Replay => ({
  v: 1,
  zone: 0,
  t0: 1000,
  start: 0,
  end: 60_000,
  length: 60_000,
  actors: [
    {
      id: '40000001',
      name: '',
      kind: 'crystal',
      pos: crystal,
      vit: [],
      tgt: [],
    },
    ...players,
  ],
  events: [],
});
const fill = (replay: Replay) =>
  fillCrystal('CloudNine', replay, (id) => id === ASTRA);
const percentAt = (replay: Replay, t: number) =>
  crystalProgress('CloudNine', replay).findLast((x) => x.t <= t + 1000)?.p ??
  NaN;

test('the crystal goes with whoever pushes it', () => {
  const pusher = player(ASTRA, [0, 0, 0, 0, 0, ...walk(30_000, 50_000)]);
  const filled = fill(
    replayWith([0, 0, 0, 0, 0, 50_000, 56.16, 0, 0, 0], pusher),
  );
  expect(percentAt(filled, 40_000)).toBeCloseTo(23.4, -1);
  expect(percentAt(filled, 50_000)).toBeCloseTo(46.8, 1);
});

test('known positions stay as they are', () => {
  const known = [0, 0, 0, 0, 0, 50_000, 56.16, 0, 0, 0];
  const filled = fill(replayWith(known, player(ASTRA, [0, 0, 0, 0, 0])));
  expect(filled.crystalKnown).toEqual([0, 50_000]);
  const rows = filled.actors[0]?.pos ?? [];
  const at = rows.findIndex((v, i) => i % 5 === 0 && v === 50_000);
  expect(rows.slice(at, at + 5)).toEqual(known.slice(5));
});

test('it waits until the chain is gone', () => {
  const pusher = player(ASTRA, [0, 0, 0, 0, 0]);
  const filled = fill(replayWith([0, 0, 0, 0, 0], pusher));
  expect(percentAt(filled, 19_000)).toBe(0);
});
