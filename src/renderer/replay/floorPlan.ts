/**
 * Floor plan for the replay, from the game's map texture on XIVAPI.
 * Falls back to one drawn from where players walked.
 */
import { cached, newCanvas, useLoaded } from './models';
import type { Terrain } from './terrain';
import { parseJson, trust } from 'utils/trust';

const API = 'https://v2.xivapi.com/api';
const CACHE_KEY = 'xivr.ccreplay.maps.v1';
const MAP_PX = 2048;

export type FloorPlan = {
  /** Transparent where there's no floor. */
  canvas: HTMLCanvasElement;
  /** The original map for the 2D view, same size as `canvas`. */
  picture: HTMLCanvasElement;
  /** World position of the top left pixel, and pixels per yalm. */
  originX: number;
  originY: number;
  scale: number;
};

type MapRow = {
  id: string;
  sizeFactor: number;
  offsetX: number;
  offsetY: number;
};

type ApiRow = {
  fields?: {
    Map?: {
      fields?: {
        Id?: string;
        SizeFactor?: number;
        OffsetX?: number;
        OffsetY?: number;
      };
    };
  };
};

const fetchMapRow = async (zone: number): Promise<MapRow> => {
  const cache = parseJson<Partial<Record<number, MapRow>>>(
    localStorage.getItem(CACHE_KEY) ?? '{}',
  );
  const known = cache[zone];
  if (known) return known;
  const response = await fetch(
    `${API}/sheet/TerritoryType/${zone}?fields=Map.Id,Map.SizeFactor,Map.OffsetX,Map.OffsetY`,
  );
  if (!response.ok) throw new Error(`XIVAPI ${response.status}`);
  const { fields } = trust<ApiRow>(await response.json());
  const map = fields?.Map?.fields;
  if (!map?.Id || !map.SizeFactor) throw new Error('No map for zone');
  const row = {
    id: map.Id,
    sizeFactor: map.SizeFactor,
    offsetX: map.OffsetX ?? 0,
    offsetY: map.OffsetY ?? 0,
  };
  localStorage.setItem(CACHE_KEY, JSON.stringify({ ...cache, [zone]: row }));
  return row;
};

export const loadImage = async (url: string) => {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  return image;
};

/** 1 for each pixel of floor. */
type Floor = { pixels: Uint8Array; w: number; h: number };

/** Itself and the 8 around it. */
const around = (i: number, w: number) =>
  [i - w, i, i + w].flatMap((middle) => [middle - 1, middle, middle + 1]);

/** Majority filter to remove JPEG noise and smooth the edges. */
const smooth = ({ pixels, w, h }: Floor): Floor => {
  const out = new Uint8Array(pixels.length);
  const offsets = around(0, w);
  for (let i = w + 1; i < pixels.length - w - 1; i += 1) {
    let count = 0;
    for (const offset of offsets) count += pixels[i + offset] ?? 0;
    if (count >= 5) out[i] = 1;
  }
  return { pixels: out, w, h };
};

const FLOOR = [58, 64, 78, 255];
const EDGE = [136, 146, 170, 255];

const paint = ({ pixels, w, h }: Floor) => {
  const canvas = newCanvas(w, h);
  const image = new ImageData(w, h);
  pixels.forEach((isFloor, i) => {
    if (!isFloor) return;
    const isInside =
      pixels[i - 1] && pixels[i + 1] && pixels[i - w] && pixels[i + w];
    image.data.set(isInside ? FLOOR : EDGE, i * 4);
  });
  canvas.getContext('2d')?.putImageData(image, 0, 0);
  return canvas;
};

/** Same brightness as in the plugin and on the website. */
const DIM = 'rgba(0, 0, 0, 0.4)';

/** On the game's maps the floor is lighter and bluer than the paper. */
const loadPlan = async (zone: number): Promise<FloorPlan> => {
  const row = await fetchMapRow(zone);
  const map = await loadImage(`${API}/asset/map/${row.id}`);
  const picture = newCanvas(MAP_PX, MAP_PX);
  const ctx = picture.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No canvas');
  ctx.drawImage(map, 0, 0, MAP_PX, MAP_PX);
  const { data } = ctx.getImageData(0, 0, MAP_PX, MAP_PX);
  const blueAt = (i: number) => data[i * 4 + 2] ?? 0;
  const paper = blueAt(8 * MAP_PX + 8);
  const pixels = new Uint8Array(MAP_PX * MAP_PX).map((_, i) =>
    blueAt(i) - paper > 16 ? 1 : 0,
  );
  const floor = smooth(smooth(smooth({ pixels, w: MAP_PX, h: MAP_PX })));
  const share = floor.pixels.reduce((sum, v) => sum + v, 0) / pixels.length;
  if (share < 0.002 || share > 0.6) throw new Error('No floor on the map');
  ctx.fillStyle = DIM;
  ctx.fillRect(0, 0, MAP_PX, MAP_PX);
  const scale = row.sizeFactor / 100;
  return {
    canvas: paint(floor),
    picture,
    scale,
    originX: -MAP_PX / 2 / scale - row.offsetX,
    originY: -MAP_PX / 2 / scale - row.offsetY,
  };
};

/** From the cells players stood on and the ones around them. */
export const planFromTerrain = (t: Terrain): FloorPlan => {
  const scale = 4;
  const size = t.cell * scale;
  const near = new Set(
    [...t.visited.keys()]
      .filter((cell) => t.visited[cell])
      .flatMap((cell) => around(cell, t.w)),
  );
  const [w, h] = [t.w * size, t.h * size];
  const pixels = new Uint8Array(w * h).map((_, i) => {
    const x = Math.floor((i % w) / size);
    const y = Math.floor(i / w / size);
    return near.has(y * t.w + x) ? 1 : 0;
  });
  const canvas = paint({ pixels, w, h });
  // The first cell is centered on minX and minY.
  const originX = t.minX - t.cell / 2;
  const originY = t.minY - t.cell / 2;
  return { canvas, picture: canvas, scale, originX, originY };
};

const getPlan = cached('Map', loadPlan);
/** Undefined until it's loaded. */
export const useFloorPlan = (zone: number) => useLoaded(getPlan, zone).value;
