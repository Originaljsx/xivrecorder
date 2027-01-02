/**
 * How far the crystal is from the middle, in percent of the way to a goal.
 * The tracks run along the map's axes and each half is 120 yalms long.
 */
import type { Arena } from './data';
import type { Point } from './teams';
import { isPlayer } from './tracker';
import type { Replay } from './types';

const HALF = 120;

/** Corners from the middle to the goal Astra pushes to. */
const TRACKS: Record<Arena, [x: number, y: number][]> = {
  Palaistra: [
    [0, 0],
    [10, 0],
    [10, -30],
    [30, -30],
    [30, 10],
    [50, 10],
  ],
  VolcanicHeart: [
    [0, -35],
    [15, -35],
    [15, -5],
    [45, -5],
    [45, 25],
    [60, 25],
  ],
  CloudNine: [
    [0, 0],
    [60, 0],
    [60, -30],
    [90, -30],
  ],
  ClockworkCastleTown: [
    [0, 0],
    [0, -30],
    [60, -30],
    [60, 0],
  ],
  RedSands: [
    [0, 0],
    [40, 0],
    [40, 20],
    [60, 20],
    [60, 60],
  ],
  BaysideBattleground: [
    [100, 100],
    [110, 100],
    [110, 150],
    [150, 150],
    [150, 130],
  ],
  ArcheiaHarmonias: [
    [100, 100],
    [100, 40],
    [160, 40],
  ],
};

const manhattan = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** The Volcanic Heart is mirrored, the others are turned by 180 degrees. */
const otherHalf = (arena: Arena, p: Point): Point => {
  const [[x, y] = [0, 0]] = TRACKS[arena];
  return { x: 2 * x - p.x, y: arena === 'VolcanicHeart' ? p.y : 2 * y - p.y };
};

/** Yalms from the middle, and how far off the track the point is. */
const along = (arena: Arena, p: Point) => {
  const corners = TRACKS[arena].map(([x, y]) => ({ x, y }));
  let passed = 0;
  let best = { far: Infinity, at: 0 };
  corners.slice(1).forEach((to, i) => {
    const from = corners[i] ?? to;
    const nearest = {
      x: Math.min(
        Math.max(p.x, Math.min(from.x, to.x)),
        Math.max(from.x, to.x),
      ),
      y: Math.min(
        Math.max(p.y, Math.min(from.y, to.y)),
        Math.max(from.y, to.y),
      ),
    };
    const far = manhattan(nearest, p);
    if (far < best.far) best = { far, at: passed + manhattan(from, nearest) };
    passed += manhattan(from, to);
  });
  return best;
};

/** Where a percent is on the map. */
export const pointAt = (arena: Arena, percent: number): Point => {
  const corners = TRACKS[arena].map(([x, y]) => ({ x, y }));
  let left = (Math.abs(percent) * HALF) / 100;
  let at = corners[0] ?? { x: 0, y: 0 };
  corners.slice(1).forEach((to, i) => {
    const from = corners[i] ?? to;
    const length = manhattan(from, to);
    const gone = Math.min(left, length);
    if (left > 0)
      at = {
        x: from.x + ((to.x - from.x) * gone) / length,
        y: from.y + ((to.y - from.y) * gone) / length,
      };
    left -= gone;
  });
  return percent < 0 ? otherHalf(arena, at) : at;
};

/** Positive if Astra is ahead. */
export const crystalPercent = (arena: Arena, p: Point) => {
  const astra = along(arena, p);
  const umbra = along(arena, otherHalf(arena, p));
  const ahead = astra.far <= umbra.far;
  const { at } = ahead ? astra : umbra;
  return ((ahead ? 1 : -1) * Math.min(at, HALF) * 100) / HALF;
};

type ProgressPoint = { t: number; p: number };

export const crystalOf = (replay: Replay) =>
  replay.actors.find((a) => a.kind === 'crystal')?.pos ?? [];

/** Yalms. It's slower than this between two positions in a row. */
const MAX_JUMP = 10;
const OFF_TRACK = 1;

/** If the crystal starts in the middle, stays on its track and never jumps. */
export const isWholeWay = (arena: Arena, pos: number[]) => {
  const points: Point[] = [];
  for (let i = 0; i + 4 < pos.length; i += 5)
    points.push({ x: pos[i + 1] ?? 0, y: pos[i + 2] ?? 0 });
  let last = pointAt(arena, 0);
  return (
    points.length > 1 &&
    points.every((p) => {
      const jump = manhattan(p, last);
      last = p;
      const far = Math.min(
        along(arena, p).far,
        along(arena, otherHalf(arena, p)).far,
      );
      return jump < MAX_JUMP && far < OFF_TRACK;
    })
  );
};

/** Only if it's known for the whole match. */
export const isCrystalTracked = (replay: Replay) =>
  crystalOf(replay).length > 0;

export const withoutCrystal = (replay: Replay): Replay => ({
  ...replay,
  actors: replay.actors.map((a) =>
    a.kind === 'crystal' ? { ...a, pos: [] } : a,
  ),
});

/** Every time the crystal moved. Times are epoch ms. */
export const crystalProgress = (arena: Arena, replay: Replay) => {
  const points: ProgressPoint[] = [];
  const pos = crystalOf(replay);
  for (let i = 0; i + 4 < pos.length; i += 5) {
    const [t = 0, x = 0, y = 0] = pos.slice(i, i + 3);
    points.push({ t: replay.t0 + t, p: crystalPercent(arena, { x, y }) });
  }
  return points;
};

/** Center to center, in yalms. Closest to the results screens. */
const REACH = 5;
const UNCHAINED_MS = 20_000;
const STEP_MS = 250;

/** Goes through rows of `size` numbers that start with their time. */
const rowReader = (flat: number[], size: number) => {
  let i = 0;
  return (t: number, column: number) => {
    while ((flat[i + size] ?? Infinity) <= t) i += size;
    return flat[i + column] ?? 0;
  };
};

/** Who is alive and on the crystal, at times that only go up. */
const onCrystal = (replay: Replay) => {
  const crystal = rowReader(crystalOf(replay), 5);
  const readers = replay.actors
    .filter(({ id }) => isPlayer(id))
    .map(({ id, pos, vit }) => ({
      id,
      place: rowReader(pos, 5),
      state: rowReader(vit, 4),
    }));
  return (t: number) => {
    const [x, y] = [crystal(t, 1), crystal(t, 2)];
    return readers
      .filter(
        ({ place, state }) =>
          Math.hypot(place(t, 1) - x, place(t, 2) - y) < REACH &&
          state(t, 1) > 0,
      )
      .map(({ id }) => id);
  };
};

/**
 * Seconds each player was on the crystal, by player ID. Usually within a few seconds of the results screen.
 */
export const timeOnCrystal = (replay: Replay) => {
  const { start = 0, end = replay.length } = replay;
  const at = onCrystal(replay);
  const steps = new Map(
    replay.actors.flatMap(({ id }) => (isPlayer(id) ? [[id, 0]] : [])),
  );
  for (let t = start + UNCHAINED_MS; t < end; t += STEP_MS)
    for (const id of at(t)) steps.set(id, (steps.get(id) ?? 0) + 1);
  return new Map(
    [...steps].map(([id, n]) => [id, Math.round((n * STEP_MS) / 1000)]),
  );
};

const CHECKPOINT = 50;
const AT_CHECKPOINT = 0.06;
/**
 * Percent of the checkpoint a second, by how many more players a team has on
 * the crystal. From matches on ccstats.
 */
const breachRate = (ahead: number) => (ahead > 0 ? 5 + 1.25 * (ahead - 1) : 0);

/**
 * How far a team is with the checkpoint, in percent. The log only has the
 * moment it breaks, when the crystal moves on. The rest is worked out from who
 * was on the crystal. `sign` is 1 for Astra and -1 for Umbra.
 */
export const checkpointProgress = (
  arena: Arena,
  replay: Replay,
  sign: 1 | -1,
  isOurs: (id: string) => boolean,
) => {
  const moves = crystalProgress(arena, replay).map(({ t, p }) => ({
    t: t - replay.t0,
    p: p * sign,
  }));
  const broken = moves.find(({ p }) => p > CHECKPOINT + AT_CHECKPOINT)?.t;
  const at = onCrystal(replay);
  const points: ProgressPoint[] = [];
  let done = 0;
  let next = 0;
  const end = broken ?? replay.end ?? replay.length;
  const first = moves.find(({ p }) => p >= CHECKPOINT - AT_CHECKPOINT)?.t;
  for (let t = first ?? end; t < end; t += STEP_MS) {
    while ((moves[next + 1]?.t ?? Infinity) <= t) next += 1;
    if (Math.abs((moves[next]?.p ?? 0) - CHECKPOINT) > AT_CHECKPOINT) continue;
    const there = at(t);
    const ours = there.filter(isOurs).length;
    const rate = breachRate(2 * ours - there.length);
    if (!rate || done >= 99) continue;
    done = Math.min(99, done + (rate * STEP_MS) / 1000);
    points.push({ t: replay.t0 + t, p: done });
  }
  if (broken !== undefined) points.push({ t: replay.t0 + broken, p: 100 });
  return points;
};
