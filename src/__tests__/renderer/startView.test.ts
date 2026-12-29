import {
  Terrain,
  startView,
} from '../../renderer/components/PvpStats/replay/replayModel';

/** Players only at (-80, 0) and (80, 20). */
const terrain: Terrain = {
  minX: -100,
  minY: -100,
  cell: 2,
  w: 101,
  h: 101,
  heights: new Float32Array(101 * 101),
  visited: new Uint8Array(101 * 101),
  minZ: 0,
  maxZ: 0,
} as Terrain;
terrain.visited[50 * 101 + 10] = 1;
terrain.visited[60 * 101 + 90] = 1;

test('starts with both spawns at the edges', () => {
  const { x, y, zoom } = startView(terrain, 1000, 700);
  expect(500 + (-80 - x) * zoom).toBeCloseTo(24, 0);
  expect(500 + (80 - x) * zoom).toBeCloseTo(976, 0);
  // Centered between the gauge and the bottom.
  expect(350 + (10 - y) * zoom).toBeCloseTo((84 + 676) / 2, 0);
});

test('fits them in 3D too', () => {
  const [w, h, tilt, fov] = [1000, 700, 0.9, 0.8];
  const { x, y, zoom } = startView(terrain, w, h, { tilt, fov });
  const lens = h / 2 / Math.tan(fov / 2);
  const across = [
    [-80, 0],
    [80, 20],
  ].map(
    ([px, py]) =>
      w / 2 + ((px - x) * lens) / (lens / zoom - (py - y) * Math.cos(tilt)),
  );
  expect(across[0]).toBeCloseTo(48, 0);
  expect(across[1]).toBeCloseTo(w - 48, 0);
});
