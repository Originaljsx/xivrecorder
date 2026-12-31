/** Shared by the 2D and 3D replay. */
import { MutableRefObject } from 'react';
import type { Object3D } from 'three';
import { getAction, iconUrl } from '../xivGameData';
import { getJob } from '../ccData';
import { ArenaMap } from './arenaMap';
import type { ArenaPicture, Things } from './arenaScenery';
import {
  ELIXIR_ICON,
  lastUseIcon,
  PlayerIcon,
  ReplayModel,
  Terrain,
} from './replayModel';

export type ViewOptions = {
  names: boolean;
  trails: boolean;
  targets: boolean;
  effects: boolean;
  follow: boolean;
  kits?: boolean;
  arena?: boolean;
  /** The circles of limit breaks, and of other abilities. */
  lbs?: boolean;
  abilities?: boolean;
  statuses?: boolean;
  /** Target marks. */
  signs?: boolean;
  /** Off by default. */
  amps?: boolean;
  /** Last action, right of the HP bar. */
  uses?: boolean;
};

export type ViewProps = {
  model: ReplayModel;
  arena: ArenaMap | null;
  /** 2D only. Drawn instead of the map. */
  picture?: ArenaPicture | null;
  /** Drawn instead of their markers. */
  things?: Things;
  /** 3D only. */
  scenery?: Object3D | null;
  /** 3D only. */
  hideRoof?: boolean;
  terrain: Terrain;
  /** ms since t0, read every frame. */
  timeRef: MutableRefObject<number>;
  selected: number | null;
  onSelect: (actor: number | null) => void;
  options: ViewOptions;
};

/** In ms of replay time. */
export const EFFECT_MS = 900;
export const TRAIL_MS = 4000;
export const DAMAGE = '#ff5a4d';
export const HEAL = '#5dff7a';
/** Brighter when full. */
export const limitGaugeColor = (gauge: number) =>
  gauge >= 1 ? '#ffe34f' : '#dc8c1e';
export const SELECT = '#ffff66';
export const CRYSTAL = '#7fe9ff';
export const SHIELD = '#ffe97f';
export const MP = '#22d3c5';

const icons = new Map<string, HTMLImageElement | null>();

/** Undefined until loaded. */
export const jobIconImage = (job: string | undefined, onLoad: () => void) => {
  const info = getJob(job);
  if (!info) return undefined;
  const known = icons.get(info.abbr);
  if (known !== undefined) return known?.naturalWidth ? known : undefined;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = onLoad;
  img.onerror = () => icons.set(info.abbr, null);
  img.src = iconUrl(info.icon);
  icons.set(info.abbr, img);
  return undefined;
};

const gameIcons = new Map<number, HTMLImageElement | null>();

/** Undefined until loaded. */
export const gameIcon = (id: number) => {
  const known = gameIcons.get(id);
  if (known !== undefined) return known?.naturalWidth ? known : undefined;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onerror = () => gameIcons.set(id, null);
  img.src = iconUrl(id);
  gameIcons.set(id, img);
  return undefined;
};

/** The last action, compared to the icons above the bar. */
export const USE_SCALE = 0.7;

/** The last action a player pressed. */
export const lastUseImage = (model: ReplayModel, actor: number, t: number) => {
  const icon = lastUseIcon(model, actor, t, (id) => getAction(id)?.icon);
  return icon === undefined ? undefined : gameIcon(icon);
};

export const kitIconImage = () => gameIcon(ELIXIR_ICON);

const iconWidth = (img: HTMLImageElement, height: number) =>
  (height * img.width) / img.height;

export const iconRowWidth = (icons: PlayerIcon[], height: number) =>
  icons.reduce((sum, { icon }) => {
    const img = gameIcon(icon);
    return img ? sum + iconWidth(img, height) + 1 : sum;
  }, -1);

/**
 * Target marks have empty edges, so they're drawn this much bigger than their
 * place in the row.
 */
const SIGN_SCALE = 1.25;

/** Target marks, then icons with the seconds left on them. */
export const drawIconRow = (
  ctx: CanvasRenderingContext2D,
  icons: PlayerIcon[],
  left: number,
  bottom: number,
  height: number,
  signs: number[] = [],
) => {
  let x = left;
  signs.forEach((id) => {
    const img = gameIcon(id);
    if (!img) return;
    const size = height * SIGN_SCALE;
    const edge = (size - height) / 2;
    ctx.drawImage(img, x - edge, bottom - height - edge, size, size);
    x += height;
  });
  ctx.font = `bold ${Math.max(7, Math.round(height * 0.55))}px "Segoe UI", Tahoma, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = height * 0.15;
  icons.forEach(({ icon, left: seconds }) => {
    const img = gameIcon(icon);
    if (!img) return;
    const w = iconWidth(img, height);
    const y = bottom - height * 0.2;
    ctx.drawImage(img, x, bottom - height, w, height);
    ctx.strokeStyle = '#000000';
    ctx.strokeText(String(seconds), x + w / 2, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(seconds), x + w / 2, y);
    x += w + 1;
  });
};

export const shortNumber = (n: number) =>
  n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n);

/** "Firstname L." */
export const shortName = (name: string) => {
  const [first, last] = name.split(' ');
  return last ? `${first} ${last[0]}.` : first;
};

export const isGuard = (statusName: string) => statusName === 'Guard';
