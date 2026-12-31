/**
 * Ground height from where players stood, since the log has no arena geometry.
 */
import type { CCReplay } from 'main/types';

export type Terrain = {
  /** Middle of the first cell. */
  minX: number;
  minY: number;
  /** Size of a cell in yalms. */
  cell: number;
  w: number;
  h: number;
  heights: Float32Array;
  /** 1 if a player stood there. */
  visited: Uint8Array;
  minZ: number;
  maxZ: number;
};

const CELL = 2;
/** Room for areas nobody walked to (spawn rooms, corners). */
const PAD = 64;

export const buildTerrain = ({ actors }: CCReplay): Terrain => {
  const points = actors
    .filter((actor) => actor.kind === 'player')
    .flatMap(({ pos }) =>
      Array.from({ length: pos.length / 5 }, (_, i) => {
        const [, x = 0, y = 0, z = 0] = pos.slice(i * 5, i * 5 + 4);
        return { x, y, z };
      }),
    );
  const [minX, maxX, minY, maxY] = points.reduce<
    [number, number, number, number]
  >(
    ([x0, x1, y0, y1], { x, y }) => [
      Math.min(x0, x),
      Math.max(x1, x),
      Math.min(y0, y),
      Math.max(y1, y),
    ],
    points.length
      ? [Infinity, -Infinity, Infinity, -Infinity]
      : [-50, 50, -50, 50],
  );
  const startX = Math.floor((minX - PAD) / CELL) * CELL;
  const startY = Math.floor((minY - PAD) / CELL) * CELL;
  const w = Math.ceil((maxX + PAD - startX) / CELL) + 1;
  const h = Math.ceil((maxY + PAD - startY) / CELL) + 1;

  const cells = new Map<number, number[]>();
  points.forEach(({ x, y, z }) => {
    const cell =
      Math.round((y - startY) / CELL) * w + Math.round((x - startX) / CELL);
    const heights = cells.get(cell);
    if (heights) heights.push(z);
    else cells.set(cell, [z]);
  });
  const heights = new Float32Array(w * h).fill(NaN);
  const visited = new Uint8Array(w * h);
  let [minZ, maxZ] = [Infinity, -Infinity];
  cells.forEach((zs, cell) => {
    const z = zs.reduce((sum, v) => sum + v, 0) / zs.length;
    heights[cell] = z;
    visited[cell] = 1;
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  });
  if (points.length === 0) {
    [minZ, maxZ] = [0, 0];
    heights.fill(0);
  }

  const isInside = (cell: number) => {
    const [x, y] = [cell % w, Math.floor(cell / w)];
    return x > 0 && y > 0 && x < w - 1 && y < h - 1;
  };
  const neighbors = (cell: number) => {
    const x = cell % w;
    return [
      x > 0 ? heights[cell - 1] : NaN,
      x < w - 1 ? heights[cell + 1] : NaN,
      heights[cell - w],
      heights[cell + w],
    ]
      .map((z = NaN) => z)
      .filter((z) => !Number.isNaN(z));
  };
  const mean = (zs: number[]) => zs.reduce((sum, z) => sum + z, 0) / zs.length;

  // Fill in cells nobody visited from their neighbors.
  let empty = [...heights.keys()].filter((c) => !visited[c]);
  while (empty.length > 0 && points.length > 0) {
    const filled = empty.map((cell) => mean(neighbors(cell)));
    empty.forEach((cell, i) => (heights[cell] = filled[i] ?? NaN));
    empty = empty.filter((cell) => Number.isNaN(heights[cell]));
  }
  // Smooth the steps between cells.
  for (let pass = 0; pass < 2; pass += 1) {
    const smooth = heights.map((z, cell) => {
      if (!isInside(cell)) return z;
      const keep = visited[cell] ? 0.6 : 0.2;
      return z * keep + mean(neighbors(cell)) * (1 - keep);
    });
    heights.set(smooth);
  }
  return {
    minX: startX,
    minY: startY,
    cell: CELL,
    w,
    h,
    heights,
    visited,
    minZ,
    maxZ,
  };
};

/** World position of the middle. */
export const middleOf = ({ minX, minY, cell, w, h }: Terrain) => ({
  x: minX + ((w - 1) * cell) / 2,
  y: minY + ((h - 1) * cell) / 2,
});

const clamp = (v: number, low: number, high: number) =>
  Math.max(low, Math.min(high, v));

/** Bilinear. */
export const heightAt = (t: Terrain, x: number, y: number) => {
  const fx = clamp((x - t.minX) / t.cell, 0, t.w - 1.001);
  const fy = clamp((y - t.minY) / t.cell, 0, t.h - 1.001);
  const [kx, ky] = [fx % 1, fy % 1];
  const cell = Math.floor(fy) * t.w + Math.floor(fx);
  const across = (from: number) =>
    (t.heights[from] ?? 0) * (1 - kx) + (t.heights[from + 1] ?? 0) * kx;
  return across(cell) * (1 - ky) + across(cell + t.w) * ky;
};

/** Yalms. Anything higher than this next to a ground circle is a wall. */
const STEP = 1;

/**
 * Height of the highest ground in a circle, without walls. A flat model lower
 * than that would be cut.
 */
export const topAt = (t: Terrain, x: number, y: number, radius: number) => {
  const middle = heightAt(t, x, y);
  const heights = Array.from({ length: 48 }, (_, i) => {
    const far = (radius * (1 + (i % 3))) / 3;
    const angle = (i * Math.PI) / 24;
    return heightAt(t, x + Math.sin(angle) * far, y + Math.cos(angle) * far);
  });
  return Math.max(middle, ...heights.filter((z) => z - middle < STEP));
};

/** Pixels to keep free around the players, for the gauge and the labels. */
const FREE = { side: 24, top: 84, bottom: 24 };
/** The labels are bigger in 3D. */
const FREE_3D = { side: 48, top: 120, bottom: 24 };

/**
 * The closest view with everywhere the players went in it. The spawns are at
 * the ends, so both teams start at the edges. `zoom` is pixels per yalm.
 * `camera` is for 3D, in radians.
 */
export const startView = (
  t: Terrain,
  width: number,
  height: number,
  camera?: { tilt: number; fov: number },
) => {
  const free = camera ? FREE_3D : FREE;
  const freeW = Math.max(50, width - 2 * free.side);
  const freeH = Math.max(50, height - free.top - free.bottom);
  const points = [...t.visited.keys()]
    .filter((cell) => t.visited[cell])
    .map((cell) => ({
      x: t.minX + (cell % t.w) * t.cell,
      y: t.minY + Math.floor(cell / t.w) * t.cell,
      up: (t.heights[cell] ?? 0) - t.minZ,
    }));
  const view = { ...middleOf(t), zoom: 0.5 };
  if (points.length === 0)
    return { ...view, zoom: Math.min(freeW, freeH) / 100 };
  const sin = camera ? Math.sin(camera.tilt) : 1;
  const cos = camera ? Math.cos(camera.tilt) : 0;
  const lens = camera && height / 2 / Math.tan(camera.fov / 2);
  // With perspective, moving the camera changes the sizes, so it takes a few
  // rounds.
  for (let round = 0; round < 40; round += 1) {
    const shown = points.map(({ x, y, up }) => {
      const away = y - view.y;
      const size = lens
        ? lens / Math.max(1, lens / view.zoom - up * sin - away * cos)
        : view.zoom;
      return { x: (x - view.x) * size, y: (away * sin - up * cos) * size };
    });
    const left = Math.min(...shown.map((p) => p.x));
    const right = Math.max(...shown.map((p) => p.x));
    const top = Math.min(...shown.map((p) => p.y));
    const bottom = Math.max(...shown.map((p) => p.y));
    view.x += (left + right) / 2 / view.zoom;
    view.y +=
      ((top + bottom) / 2 - (free.top - free.bottom) / 2) / view.zoom / sin;
    view.zoom *=
      Math.min(
        freeW / Math.max(1, right - left),
        freeH / Math.max(1, bottom - top),
      ) ** 0.7;
  }
  return view;
};
