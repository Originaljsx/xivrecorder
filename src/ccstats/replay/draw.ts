/** Shared by the 2D and 3D replay. */
import type { Object3D } from 'three';
import { getAction, iconUrl } from '../stats/gameData';
import { RECUPERATE_MP } from '../stats/log';
import { getJob } from '../stats/match';
import {
  SIGN_ICONS,
  lastUseIcon,
  playerIconsAt,
  type PlayerIcon,
} from './icons';
import { limitGaugeAt, type Actor, type ReplayModel } from './model';
import type { ViewOptions } from './options';
import type { Terrain } from './terrain';
import { spansAt, type ActorState } from './track';
import type { FloorPlan } from './floorPlan';

export type ViewProps = {
  model: ReplayModel;
  terrain: Terrain;
  plan: FloorPlan;
  /** The arena's model. */
  arena: Object3D | undefined;
  /** Without the models from the game. */
  isSimple: boolean;
  /** ms since t0, read every frame. */
  time: { readonly current: number };
  selected: Actor | undefined;
  onSelect: (actor: Actor | undefined) => void;
  /** They moved the 2D view. */
  onDrag: () => void;
  options: ViewOptions;
  /** Goes back to the starting view when it changes. */
  resets: number;
};

export const RED = '#e0453c';
export const CRYSTAL = '#7fe9ff';
export const SHIELD = '#ffe97f';
/** Gray if it's too low for Recuperate. */
export const mpColor = (mp: number) =>
  mp < RECUPERATE_MP ? '#a9aeb5' : '#22d3c5';
/** Brighter when full. */
export const limitGaugeColor = (gauge: number) =>
  gauge >= 1 ? '#ffe34f' : '#dc8c1e';

export const font = (px: number, weight = 'bold') =>
  `${weight} ${px}px 'Noto Sans', 'Segoe UI', Arial, sans-serif`;

const images = new Map<number, HTMLImageElement>();

/** An icon from the game, undefined until it's loaded. */
export const gameIcon = (id: number) => {
  let image = images.get(id);
  if (!image) {
    image = new Image();
    image.src = iconUrl(id);
    images.set(id, image);
  }
  return image.naturalWidth ? image : undefined;
};

/** Text with a black outline. */
export const drawText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color = '#ffffff',
  outline = 3,
) => {
  ctx.lineJoin = 'round';
  ctx.lineWidth = outline;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
};

/** Text with a shadow. */
export const drawLabel = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color = '#ffffff',
) => {
  ctx.fillStyle = '#000000';
  ctx.fillText(text, x + 1, y + 1);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
};

/** At a scale of 1 it's as big as in the plugin. */
type Bars = { x: number; bottom: number; width: number; scale: number };

/** HP and shield, MP, limit gauge. Knocked out players keep their gauge. */
export const drawBars = (
  ctx: CanvasRenderingContext2D,
  state: ActorState,
  color: string,
  gauge: number | undefined,
  { x, bottom, width, scale }: Bars,
) => {
  const isAlive = state.life === 'alive';
  const gaugeAt = isAlive ? 8 : 0;
  const height = gaugeAt + (gauge === undefined ? 0 : 3);
  const top = bottom - height * scale;
  if (height === 0) return top;
  const bar = (from: number, to: number, value: number, fill: string) => {
    ctx.fillStyle = fill;
    const filled = width * Math.min(1, value);
    ctx.fillRect(x, top + from * scale, filled, (to - from) * scale);
  };
  ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
  ctx.fillRect(x - scale, top - scale, width + 2 * scale, bottom - top + scale);
  if (gauge !== undefined)
    bar(gaugeAt, gaugeAt + 2, gauge, limitGaugeColor(gauge));
  if (!isAlive) return top;
  bar(0, 4.5, state.hp / (state.maxHp || 1), color);
  bar(0, 2, state.shield / 100, SHIELD);
  bar(5, 7, state.mp / 10000, mpColor(state.mp));
  return top;
};

/** Their job's icon in a circle of their color. */
export const drawJob = (
  ctx: CanvasRenderingContext2D,
  { job, color }: Actor,
  life: ActorState['life'],
  x: number,
  y: number,
  radius: number,
) => {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = life === 'alive' ? color : '#3a3a3a';
  ctx.fill();
  const icon = gameIcon(getJob(job)?.icon ?? 0);
  if (icon) {
    // Without its corners.
    const size = radius * 2.2;
    ctx.save();
    ctx.clip();
    ctx.drawImage(icon, x - size / 2, y - size / 2, size, size);
    ctx.restore();
    return;
  }
  ctx.font = font(radius * 0.75);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(job ?? '?', x, y);
};

export type Overhead = {
  signs: number[];
  icons: PlayerIcon[];
  lastUse: HTMLImageElement | undefined;
};

/** What's drawn next to the bars. Only what has loaded. */
export const overheadAt = (
  actor: Actor,
  t: number,
  options: ViewOptions,
): Overhead => {
  const lastUse = options.uses
    ? lastUseIcon(actor, t, (id) => getAction(id)?.icon)
    : undefined;
  return {
    signs: options.signs
      ? spansAt(actor.signs, t).flatMap(({ sign }) => SIGN_ICONS[sign] ?? [])
      : [],
    icons: playerIconsAt(actor, t, options),
    lastUse: lastUse === undefined ? undefined : gameIcon(lastUse),
  };
};

/**
 * Target marks have empty edges, so they're drawn this much bigger than their
 * place in the row.
 */
const SIGN_SCALE = 1.25;

/** Target marks, then icons with the seconds left on them. */
export const drawIconRow = (
  ctx: CanvasRenderingContext2D,
  { signs, icons }: Overhead,
  left: number,
  bottom: number,
  height: number,
) => {
  let x = left;
  signs.forEach((id) => {
    const image = gameIcon(id);
    if (!image) return;
    const size = height * SIGN_SCALE;
    const edge = (size - height) / 2;
    ctx.drawImage(image, x - edge, bottom - height - edge, size, size);
    x += height;
  });
  const size = Math.max(8, height * 0.65);
  ctx.font = font(size, 'normal');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  icons.forEach((icon) => {
    const image = gameIcon(icon.icon);
    if (!image) return;
    const width = (height * image.width) / image.height;
    ctx.drawImage(image, x, bottom - height, width, height);
    const middle = x + width / 2;
    const y = bottom + 1 - size / 2;
    drawText(ctx, String(icon.left), middle, y, '#ffffff', height * 0.14);
    x += width + 1;
  });
};

/** The last action, compared to the icons above the bar. */
export const LAST_USE_SCALE = 0.7;

export const gaugeOf = (actor: Actor, state: ActorState, t: number) =>
  state.life === 'left' ? undefined : limitGaugeAt(actor, t);
