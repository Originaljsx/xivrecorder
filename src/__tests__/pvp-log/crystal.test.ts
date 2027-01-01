import { checkpointProgress } from 'pvp-log/crystal';
import type { Replay, ReplayActor } from 'pvp-log/types';

const player = (id: string, x: number): ReplayActor => ({
  id,
  name: id,
  kind: 'player',
  pos: [0, x, 0, 0, 0],
  vit: [0, 1, 1, 0],
  tgt: [],
});
const ASTRA = '10000001';
const UMBRA = '10000002';

/** The crystal waits 60 yalms out until 30s, then moves on. */
const replayWith = (...players: ReplayActor[]): Replay => ({
  v: 1,
  zone: 0,
  t0: 1000,
  length: 40_000,
  actors: [
    {
      id: '40000001',
      name: '',
      kind: 'crystal',
      pos: [0, 0, 0, 0, 0, 10_000, 60, 0, 0, 0, 30_000, 60, -5, 0, 0],
      vit: [],
      tgt: [],
    },
    ...players,
  ],
  events: [],
});
const progress = (replay: Replay) =>
  checkpointProgress('CloudNine', replay, 1, (id) => id === ASTRA);

test('one more player on the crystal breaks 5% a second', () => {
  const points = progress(replayWith(player(ASTRA, 60)));
  expect(points.find(({ t }) => t === 15_750)?.p).toBe(25);
  expect(points.at(-1)).toEqual({ t: 31_000, p: 100 });
});

test('nothing happens while the crystal is contested', () => {
  const points = progress(replayWith(player(ASTRA, 60), player(UMBRA, 60)));
  expect(points).toEqual([{ t: 31_000, p: 100 }]);
});
