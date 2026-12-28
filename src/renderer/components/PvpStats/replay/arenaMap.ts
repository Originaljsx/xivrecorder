/**
 * The arena floor plan for the replay views.
 *
 * XIV Recorder has no game data, so the plan comes from the game's own map
 * texture on XIVAPI (public game data; only the zone's numeric id is sent).
 * The 2D view shows it as it is, only dimmed; the 3D view restyles it for its
 * floor. If that is unavailable, a plan is drawn from where
 * the players walked instead.
 */
import { useEffect, useState } from 'react';
import { Terrain } from './replayModel';

const API = 'https://v2.xivapi.com/api';
const CACHE_KEY = 'xivr.ccreplay.maps.v1';
const MAP_PX = 2048;

export type ArenaMap = {
  /** Floor plan; transparent where there is no floor. */
  canvas: HTMLCanvasElement;
  /** The game's own map, the same size as `canvas`, for the 2D view. */
  picture?: HTMLCanvasElement;
  /** World position of the canvas' top-left pixel, and pixels per yalm. */
  originX: number;
  originY: number;
  scale: number;
  /** World bounds of the floor: [minX, minY, maxX, maxY]. */
  bounds: [number, number, number, number];
  /** True when drawn from the game's map rather than player movement. */
  fromGame: boolean;
};

type MapRow = {
  id: string;
  sizeFactor: number;
  offsetX: number;
  offsetY: number;
};

const FLOOR = [58, 64, 78];
const EDGE = [136, 146, 170];
/** How bright the game's map is drawn, as in the plugin and on the website. */
const PICTURE_LIGHT = 0x9a / 0xff;

const readCache = (): Record<string, MapRow> => {
  try {
    return JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? '{}');
  } catch {
    return {};
  }
};

const fetchMapRow = async (zone: number): Promise<MapRow> => {
  const cache = readCache();
  if (cache[zone]) return cache[zone];
  const res = await fetch(
    `${API}/sheet/TerritoryType/${zone}?fields=Map.Id,Map.SizeFactor,Map.OffsetX,Map.OffsetY`,
  );
  if (!res.ok) throw new Error(`XIVAPI ${res.status}`);
  const map = (await res.json()).fields?.Map?.fields;
  if (!map?.Id || !map.SizeFactor) throw new Error('No map for zone');
  const row: MapRow = {
    id: map.Id,
    sizeFactor: map.SizeFactor,
    offsetX: map.OffsetX ?? 0,
    offsetY: map.OffsetY ?? 0,
  };
  try {
    cache[zone] = row;
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore quota errors
  }
  return row;
};

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Map image failed to load'));
    img.src = url;
  });

/**
 * Majority filter: drops JPEG speckle and smooths the ragged edge left by
 * thresholding the map's soft shadows.
 */
const smooth = (floor: Uint8Array, w: number, h: number) => {
  const out = new Uint8Array(floor.length);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const n =
        floor[i - w - 1] +
        floor[i - w] +
        floor[i - w + 1] +
        floor[i - 1] +
        floor[i] +
        floor[i + 1] +
        floor[i + w - 1] +
        floor[i + w] +
        floor[i + w + 1];
      out[i] = n >= 5 ? 1 : 0;
    }
  }
  return out;
};

/** World bounds of the floor pixels. */
const floorBounds = (
  floor: Uint8Array,
  w: number,
  h: number,
  originX: number,
  originY: number,
  scale: number,
): [number, number, number, number] => {
  let x0 = w;
  let y0 = h;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!floor[y * w + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return [
    originX + x0 / scale,
    originY + y0 / scale,
    originX + (x1 + 1) / scale,
    originY + (y1 + 1) / scale,
  ];
};

/** Paint floor pixels and outline them; `floor` is 1 per walkable pixel. */
const paintPlan = (
  canvas: HTMLCanvasElement,
  floor: Uint8Array,
  w: number,
  h: number,
) => {
  const ctx = canvas.getContext('2d')!;
  const out = ctx.createImageData(w, h);
  const d = out.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!floor[i]) continue;
      const edge =
        x === 0 ||
        y === 0 ||
        x === w - 1 ||
        y === h - 1 ||
        !floor[i - 1] ||
        !floor[i + 1] ||
        !floor[i - w] ||
        !floor[i + w];
      const c = edge ? EDGE : FLOOR;
      d[i * 4] = c[0];
      d[i * 4 + 1] = c[1];
      d[i * 4 + 2] = c[2];
      d[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
};

/** The game's map, dimmed so that players stand out on it. */
const dimmed = (img: HTMLImageElement) => {
  const canvas = document.createElement('canvas');
  canvas.width = MAP_PX;
  canvas.height = MAP_PX;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, MAP_PX, MAP_PX);
  ctx.fillStyle = `rgba(0, 0, 0, ${1 - PICTURE_LIGHT})`;
  ctx.fillRect(0, 0, MAP_PX, MAP_PX);
  return canvas;
};

/**
 * The game's maps are parchment: floor is drawn lighter (and bluer) than the
 * paper around it. Returns null if that does not pick out a sensible area.
 */
const planFromGameMap = (
  img: HTMLImageElement,
  row: MapRow,
): ArenaMap | null => {
  const canvas = document.createElement('canvas');
  canvas.width = MAP_PX;
  canvas.height = MAP_PX;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, MAP_PX, MAP_PX);
  const src = ctx.getImageData(0, 0, MAP_PX, MAP_PX).data;
  const paper = src[(8 * MAP_PX + 8) * 4 + 2];
  let floor = new Uint8Array(MAP_PX * MAP_PX);
  for (let i = 0; i < floor.length; i++) {
    if (src[i * 4 + 2] - paper > 16) floor[i] = 1;
  }
  floor = smooth(
    smooth(smooth(floor, MAP_PX, MAP_PX), MAP_PX, MAP_PX),
    MAP_PX,
    MAP_PX,
  );
  let n = 0;
  for (let i = 0; i < floor.length; i++) n += floor[i];
  const share = n / floor.length;
  if (share < 0.002 || share > 0.6) return null;
  ctx.clearRect(0, 0, MAP_PX, MAP_PX);
  paintPlan(canvas, floor, MAP_PX, MAP_PX);
  const scale = row.sizeFactor / 100;
  const originX = -MAP_PX / 2 / scale - row.offsetX;
  const originY = -MAP_PX / 2 / scale - row.offsetY;
  return {
    canvas,
    picture: dimmed(img),
    scale,
    originX,
    originY,
    bounds: floorBounds(floor, MAP_PX, MAP_PX, originX, originY, scale),
    fromGame: true,
  };
};

/** Floor plan from the cells players stood on, widened a little. */
export const planFromTerrain = (t: Terrain): ArenaMap => {
  const scale = 4;
  const w = Math.round(t.w * t.cell * scale);
  const h = Math.round(t.h * t.cell * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const reach = 1;
  const near = new Uint8Array(t.w * t.h);
  for (let y = 0; y < t.h; y++) {
    for (let x = 0; x < t.w; x++) {
      if (!t.visited[y * t.w + x]) continue;
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < t.w && ny < t.h) {
            near[ny * t.w + nx] = 1;
          }
        }
      }
    }
  }
  const floor = new Uint8Array(w * h);
  const per = t.cell * scale;
  for (let y = 0; y < h; y++) {
    const cy = Math.min(t.h - 1, Math.floor(y / per));
    for (let x = 0; x < w; x++) {
      floor[y * w + x] =
        near[cy * t.w + Math.min(t.w - 1, Math.floor(x / per))];
    }
  }
  paintPlan(canvas, floor, w, h);
  // Cell (0,0) is centred on minX/minY.
  const originX = t.minX - t.cell / 2;
  const originY = t.minY - t.cell / 2;
  return {
    canvas,
    scale,
    originX,
    originY,
    bounds: floorBounds(floor, w, h, originX, originY, scale),
    fromGame: false,
  };
};

const loaded = new Map<number, Promise<ArenaMap | null>>();

const loadGameMap = (zone: number) => {
  if (!loaded.has(zone)) {
    loaded.set(
      zone,
      (async () => {
        try {
          const row = await fetchMapRow(zone);
          const img = await loadImage(`${API}/asset/map/${row.id}`);
          return planFromGameMap(img, row);
        } catch (e) {
          console.warn('[CCReplay] Arena map unavailable:', e);
          loaded.delete(zone);
          return null;
        }
      })(),
    );
  }
  return loaded.get(zone)!;
};

/**
 * Floor plan for a zone: the walked-area plan straight away, replaced by the
 * game's map once it has loaded.
 */
export const useArenaMap = (zone: number | undefined, terrain?: Terrain) => {
  const [game, setGame] = useState<{ zone: number; map: ArenaMap } | null>(
    null,
  );
  const [fallback, setFallback] = useState<ArenaMap | null>(null);

  useEffect(() => {
    setFallback(terrain ? planFromTerrain(terrain) : null);
  }, [terrain]);

  useEffect(() => {
    if (!zone) return undefined;
    let live = true;
    loadGameMap(zone).then((map) => live && map && setGame({ zone, map }));
    return () => {
      live = false;
    };
  }, [zone]);

  return game && game.zone === zone ? game.map : fallback;
};
