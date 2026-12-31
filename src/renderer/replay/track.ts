/** Reads the flat arrays of a replay (src/main/CCReplay.ts) at any time. */
import type { CCReplayActor } from 'main/types';

/** Larger gaps between samples are a respawn or teleport. */
const TELEPORT_YALMS = 40;
/**
 * Standing still isn't logged, so after a longer gap only the last MOVE_MS is
 * movement.
 */
const STILL_MS = 1500;
const MOVE_MS = 700;

/** x east, y south, z up, h the heading with 0 for south. */
export type Spot = { x: number; y: number; z: number; h: number };

/** The last row at or before `t` in rows of `width` numbers, or -1. */
export const rowAt = (track: number[], width: number, t: number) => {
  let low = 0;
  let high = track.length / width;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((track[middle * width] ?? Infinity) <= t) low = middle + 1;
    else high = middle;
  }
  return low - 1;
};

const row = (track: number[], width: number, index: number) =>
  track.slice(index * width, (index + 1) * width);

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export const positionAt = (
  { pos }: CCReplayActor,
  t: number,
): Spot | undefined => {
  if (pos.length === 0) return undefined;
  const index = Math.max(0, rowAt(pos, 5, t));
  const [start = 0, x = 0, y = 0, z = 0, h = 0] = row(pos, 5, index);
  const [end = Infinity, x1 = x, y1 = y, z1 = z, h1 = h] = row(
    pos,
    5,
    index + 1,
  );
  const from = end - start > STILL_MS ? end - MOVE_MS : start;
  const isTeleport = Math.hypot(x1 - x, y1 - y) > TELEPORT_YALMS;
  if (t <= from || isTeleport) return { x, y, z, h };
  const k = (t - from) / (end - from);
  const turn = Math.atan2(Math.sin(h1 - h), Math.cos(h1 - h));
  return {
    x: mix(x, x1, k),
    y: mix(y, y1, k),
    z: mix(z, z1, k),
    h: h + turn * k,
  };
};

export type ActorState = {
  /** Undefined until they're seen. */
  at: Spot | undefined;
  life: 'alive' | 'dead' | 'left';
  hp: number;
  maxHp: number;
  mp: number;
  /** Percent of max HP. */
  shield: number;
  /** Actor index, or -1. */
  target: number;
};

const lifeAt = ({ vit, away }: CCReplayActor, t: number) => {
  if (away && rowAt(away, 1, t) % 2 === 0) return 'left';
  const index = rowAt(vit, 4, t);
  return index >= 0 && row(vit, 4, index)[1] === 0 ? 'dead' : 'alive';
};

export const stateAt = (actor: CCReplayActor, t: number): ActorState => {
  const { vit, shield = [], tgt } = actor;
  const [, hp = 0, maxHp = 0, mp = 0] = row(
    vit,
    4,
    Math.max(0, rowAt(vit, 4, t)),
  );
  return {
    at: positionAt(actor, t),
    life: lifeAt(actor, t),
    hp,
    maxHp,
    mp,
    shield: shield[rowAt(shield, 2, t) * 2 + 1] ?? 0,
    target: tgt[rowAt(tgt, 2, t) * 2 + 1] ?? -1,
  };
};

type Path = { x: number; y: number; path?: number[] | undefined };

/** Something that moves along `path` (t, x, y repeated), or never does. */
export const pathAt = ({ x, y, path = [] }: Path, t: number) => {
  const index = Math.max(0, rowAt(path, 3, t));
  const [start = 0, x0 = x, y0 = y] = row(path, 3, index);
  const [end = Infinity, x1 = x0, y1 = y0] = row(path, 3, index + 1);
  const isWait = end - start > 3000;
  const isTeleport = Math.hypot(x1 - x0, y1 - y0) > 30;
  if (t <= start || isWait || isTeleport) return { x: x0, y: y0 };
  const k = (t - start) / (end - start);
  return { x: mix(x0, x1, k), y: mix(y0, y1, k) };
};

/** The way it last moved, 0 (south) before that. */
export const headingAt = (moving: Path, t: number) => {
  const { path = [] } = moving;
  const { x, y } = pathAt(moving, t);
  for (let index = rowAt(path, 3, t); index >= 0; index -= 1) {
    const [, x0 = x, y0 = y] = row(path, 3, index);
    if (Math.hypot(x - x0, y - y0) > 0.3) return Math.atan2(x - x0, y - y0);
  }
  return 0;
};

/** ms since t0. */
export type Span = { from: number; to: number };

export const spansAt = <T extends Span>(spans: T[], t: number) =>
  spans.filter((s) => s.from <= t && t < s.to);
