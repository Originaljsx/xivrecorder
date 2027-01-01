/**
 * Without OverlayPlugin the log has the crystal only when its statuses change,
 * up to three minutes apart. This works out the way in between from who stood
 * on it. The numbers are from logs that have the crystal all the time.
 */
import {
  CHECKPOINT,
  crystalOf,
  crystalProgress,
  pointAt,
  rowReader,
  STEP_MS,
  UNCHAINED_MS,
} from './crystal';
import type { Arena } from './data';
import { isPlayer } from './tracker';
import type { Replay } from './types';

/** Percent of the way to a goal. The crystal moves whole cells a step. */
const CELL = 0.2925;
const MIDDLE = Math.ceil(100 / CELL);
const CELLS = 2 * MIDDLE + 1;
/** 2.34% a second, however many push it. */
const PUSH = 2;
/** 3.5% a second, over ground the team already had and back to the middle. */
const FAST = 3;
const MOVES = [0, PUSH, -PUSH, FAST, -FAST];
/** With nobody on it for this long, it goes back to the middle. */
const ALONE_MS = 5000;
/** In yalms. A bit more than on the results screen, positions come late. */
const REACH = 5.5;
/** How long a match is without overtime. */
const TIME_MS = 300_000;
/** In cells. */
const AT_GOAL = 8;
/** Closer positions than this need nothing in between. */
const HOLE_MS = 2000;

/** What speaks against a step. Fitting the players is 0, or one of these. */
const NOBODY = 0.1;
const OTHER_SPEED = 0.3;
const AGAINST = 2;
/** Past a checkpoint the log doesn't have as broken yet. */
const CROSSING = 3;

type Known = { t: number; p: number };
/** Who is on the crystal, if it's at a cell. */
type Crowd = { astra: boolean; umbra: boolean; isLeft: boolean };

const cellOf = (p: number) => Math.round(p / CELL) + MIDDLE;
const percentOf = (cell: number) =>
  Math.max(-100, Math.min(100, (cell - MIDDLE) * CELL));
const isAtCheckpoint = (cell: number) =>
  Math.abs(Math.abs(percentOf(cell)) - CHECKPOINT) < CELL;

/** What both teams have done so far. */
class Ground {
  private readonly furthest = { astra: 0, umbra: 0 };

  private readonly broken = { astra: false, umbra: false };

  reach(p: number) {
    this.furthest.astra = Math.max(this.furthest.astra, p);
    this.furthest.umbra = Math.max(this.furthest.umbra, -p);
  }

  /** The log has the crystal here, so the checkpoint before it is broken. */
  isAt(p: number) {
    if (p > CHECKPOINT + CELL) this.broken.astra = true;
    if (p < -CHECKPOINT - CELL) this.broken.umbra = true;
    this.reach(p);
  }

  pushOf(cell: number, isAstra: boolean) {
    const p = percentOf(cell);
    const isOld = isAstra ? p < this.furthest.astra : -p < this.furthest.umbra;
    return (isOld ? FAST : PUSH) * (isAstra ? 1 : -1);
  }

  crossing(from: number, to: number) {
    const edge = CHECKPOINT + CELL / 2;
    const isOver =
      Math.abs(percentOf(from)) <= edge && Math.abs(percentOf(to)) > edge;
    if (!isOver) return 0;
    const isBroken = to > MIDDLE ? this.broken.astra : this.broken.umbra;
    return isBroken ? 0 : CROSSING;
  }
}

const aloneCost = (move: number, cell: number, isLeft: boolean) => {
  const isHome = Math.abs(cell - MIDDLE) < FAST;
  const isBack = Math.abs(move) === FAST && move * (cell - MIDDLE) < 0;
  const isRight = isLeft && !isHome ? isBack : !move;
  return isRight ? NOBODY : 1;
};

const contestedCost = (move: number) => (move ? 1 : 0);

const pushedCost = (move: number, cell: number, pushed: number) => {
  if (move === pushed) return 0;
  // It waits at a checkpoint until that breaks.
  if (!move) return isAtCheckpoint(cell) ? 0 : 1;
  return Math.sign(move) === Math.sign(pushed) ? OTHER_SPEED : AGAINST;
};

const costOf = (move: number, cell: number, crowd: Crowd, ground: Ground) => {
  const { astra, umbra, isLeft } = crowd;
  const crossing = ground.crossing(cell, cell + move);
  if (!astra && !umbra) return crossing + aloneCost(move, cell, isLeft);
  if (astra && umbra) return crossing + contestedCost(move);
  return crossing + pushedCost(move, cell, ground.pushOf(cell, astra));
};

/** Who is at each cell, at times that only go up. */
const crowdReader = (
  arena: Arena,
  replay: Replay,
  isAstra: (id: string) => boolean,
) => {
  const spots = Array.from({ length: CELLS }, (_, cell) =>
    pointAt(arena, percentOf(cell)),
  );
  const visited = new Float64Array(CELLS).fill(
    (replay.start ?? 0) + UNCHAINED_MS,
  );
  const readers = replay.actors
    .filter(({ id }) => isPlayer(id))
    .map(({ id, pos, vit }) => ({
      team: isAstra(id) ? ('astra' as const) : ('umbra' as const),
      place: rowReader(pos, 5),
      state: rowReader(vit, 4),
    }));
  return (t: number): Crowd[] => {
    const alive = readers
      .filter(({ state }) => state(t, 1) > 0)
      .map(({ team, place }) => ({ team, x: place(t, 1), y: place(t, 2) }));
    return spots.map((spot, cell) => {
      const crowd = { astra: false, umbra: false, isLeft: false };
      for (const { team, x, y } of alive)
        if ((x - spot.x) ** 2 + (y - spot.y) ** 2 < REACH ** 2)
          crowd[team] = true;
      if (crowd.astra || crowd.umbra) visited[cell] = t;
      else crowd.isLeft = t - (visited[cell] ?? 0) > ALONE_MS;
      return crowd;
    });
  };
};

/** One step for every cell the crystal can be at. */
const stepFrom = (
  costs: Float64Array,
  crowds: Crowd[],
  ground: Ground,
  isChained: boolean,
) => {
  const next = new Float64Array(CELLS).fill(Infinity);
  const moves = new Int8Array(CELLS);
  costs.forEach((cost, cell) => {
    const crowd = crowds[cell];
    if (cost === Infinity || !crowd) return;
    for (const move of isChained ? [0] : MOVES) {
      const to = cell + move;
      const total = cost + costOf(move, cell, crowd, ground);
      if (total >= (next[to] ?? -1)) continue;
      next[to] = total;
      moves[to] = move;
    }
  });
  return { next, moves };
};

const bestEnd = (costs: Float64Array, goal: number | undefined) => {
  let best = { cell: 0, score: Infinity };
  costs.forEach((cost, cell) => {
    const score = cost + (goal === undefined ? 0 : Math.abs(cell - goal));
    if (score < best.score) best = { cell, score };
  });
  return best.cell;
};

/**
 * Puts the way between the known positions into the replay. Of all ways from
 * one to the next, it takes the one that fits the players best.
 */
export const fillCrystal = (
  arena: Arena,
  replay: Replay,
  isAstra: (id: string) => boolean,
): Replay => {
  const { start = 0, end = replay.length, t0 } = replay;
  const rows = crystalOf(replay);
  const known = crystalProgress(arena, replay).map(
    ({ t, p }): Known => ({ t: t - t0, p }),
  );
  if (!known.length) return replay;
  const crowdsAt = crowdReader(arena, replay, isAstra);
  const ground = new Ground();

  const wayBetween = (from: Known, to: Known | undefined) => {
    const steps = Math.floor(((to?.t ?? end) - from.t) / STEP_MS);
    let costs = new Float64Array(CELLS).fill(Infinity);
    costs[cellOf(from.p)] = 0;
    const taken: Int8Array[] = [];
    for (let n = 1; n <= steps; n += 1) {
      const t = from.t + n * STEP_MS;
      const isChained = t < start + UNCHAINED_MS;
      const step = stepFrom(costs, crowdsAt(t), ground, isChained);
      costs = step.next;
      taken.push(step.moves);
    }
    let cell = bestEnd(costs, to && cellOf(to.p));
    // Before the time is up, it only ends at a goal.
    const atGoal = costs.map((cost, c) =>
      c < AT_GOAL || c >= CELLS - AT_GOAL ? cost : Infinity,
    );
    const isGoal =
      !to &&
      end - start < TIME_MS - 1000 &&
      atGoal.some((cost) => cost < Infinity);
    if (isGoal) cell = bestEnd(atGoal, undefined);
    const way: number[] = [];
    for (const moves of taken.reverse()) {
      way.push(percentOf(cell));
      cell -= moves[cell] ?? 0;
    }
    way.reverse();
    const last = way.at(-1);
    if (isGoal && last) way[way.length - 1] = Math.sign(last) * 100;
    return way;
  };

  const pos = known.flatMap((from, i) => {
    const row = rows.slice(i * 5, i * 5 + 5);
    const [, , , z = 0, heading = 0] = row;
    const to = known[i + 1];
    const nextZ = rows[i * 5 + 8] ?? z;
    const heightAt = (p: number) => {
      if (!to || to.p === from.p) return z;
      const gone = (p - from.p) / (to.p - from.p);
      return z + (nextZ - z) * Math.max(0, Math.min(1, gone));
    };
    ground.isAt(from.p);
    if (to && to.t - from.t < HOLE_MS) return row;
    const way = wayBetween(from, to);
    way.forEach((p) => ground.reach(p));
    // The last step is as good as at the next position. Where it stands
    // still, the first and the last step are enough.
    const filled = (to ? way.slice(0, -1) : way).flatMap((p, n) => {
      if (p === way[n - 1] && p === way[n + 1]) return [];
      const { x, y } = pointAt(arena, p);
      return [from.t + (n + 1) * STEP_MS, x, y, heightAt(p), heading];
    });
    return [...row, ...filled];
  });
  return {
    ...replay,
    crystalKnown: known.map(({ t }) => t),
    actors: replay.actors.map((a) =>
      a.kind === 'crystal' ? { ...a, pos } : a,
    ),
  };
};
