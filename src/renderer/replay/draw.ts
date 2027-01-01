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
import { limitGaugeAt, type Actor, type Cast, type ReplayModel } from './model';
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
  options: ViewOptions;
};

/** In ms of replay time. */
export const EFFECT_MS = 900;
export const TRAIL_MS = 4000;
/** Jumps in a trail are a respawn or teleport. */
export const TRAIL_GAP = 12;
export const DAMAGE = '#ff5a4d';
export const HEAL = '#5dff7a';
export const SELECT = '#ffff66';
export const CRYSTAL = '#7fe9ff';
export const SHIELD = '#ffe97f';
/** Gray if it's too low for Recuperate. */
export const mpColor = (mp: number) =>
  mp < RECUPERATE_MP ? '#a9aeb5' : '#22d3c5';
export const LIMIT_GAUGE = '#dc8c1e';
/** A full gauge, in the gold of the game's (ui/uld/LimitBreak.uld). */
const FULL_GAUGE = ['#ff7f0d', '#ffd112', '#ffff18', '#ffd112', '#ff7f0d'];
const GAUGE_GLOW = '#ffa51e';

export const shortNumber = (n: number) =>
  n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n);

export const font = (px: number, weight = 'bold') =>
  `${weight} ${px}px "Segoe UI", Tahoma, sans-serif`;

const images = new Map<number, HTMLImageElement>();

/** An icon from the game, undefined until it's loaded. */
export const gameIcon = (id: number) => {
  let image = images.get(id);
  if (!image) {
    image = new Image();
    image.crossOrigin = 'anonymous';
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

/** `size` is the height of the HP bar. */
type Bars = { x: number; bottom: number; width: number; size: number };

/** With a glow around it. */
const drawFullGauge = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
) => {
  const fill = ctx.createLinearGradient(x, 0, x + width, 0);
  FULL_GAUGE.forEach((color, i) =>
    fill.addColorStop(i / (FULL_GAUGE.length - 1), color),
  );
  ctx.save();
  ctx.fillStyle = fill;
  ctx.shadowColor = GAUGE_GLOW;
  // Shadows ignore the canvas' scale.
  ctx.shadowBlur = height * 1.7 * ctx.getTransform().a;
  ctx.fillRect(x, y, width, height);
  ctx.restore();
};

/** Returns the top. Knocked out players keep their limit gauge. */
export const drawBars = (
  ctx: CanvasRenderingContext2D,
  state: ActorState,
  color: string,
  gauge: number | undefined,
  { x, bottom, width, size }: Bars,
) => {
  const isAlive = state.life === 'alive';
  const rows = [
    ...(isAlive
      ? [
          { value: state.hp / (state.maxHp || 1), color, height: 1 },
          { value: state.mp / 10000, color: mpColor(state.mp), height: 0.4 },
        ]
      : []),
    ...(gauge === undefined
      ? []
      : [{ value: gauge, color: LIMIT_GAUGE, height: 0.4 }]),
  ];
  const gap = size / 8;
  const height = rows.reduce((sum, r) => sum + r.height * size + gap, gap);
  if (rows.length === 0) return bottom;
  const y = bottom - height;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.fillRect(x - gap, y, width + 2 * gap, height);
  const isFull = gauge !== undefined && gauge >= 1;
  // First, so that its glow is behind the others. Thicker than the rest.
  if (isFull) {
    const tall = size * 0.65;
    drawFullGauge(ctx, x, bottom - gap / 2 - tall, width, tall);
  }
  let top = y + gap;
  (isFull ? rows.slice(0, -1) : rows).forEach((bar) => {
    ctx.fillStyle = bar.color;
    ctx.fillRect(x, top, width * Math.min(1, bar.value), bar.height * size);
    top += bar.height * size + gap;
  });
  if (isAlive && state.shield > 0) {
    ctx.fillStyle = SHIELD;
    const shield = Math.min(1, state.shield / 100);
    ctx.fillRect(x, y + gap, width * shield, size / 2);
  }
  return y;
};

/** The bar of a cast with its name below. `x` is the middle. */
export const drawCast = (
  ctx: CanvasRenderingContext2D,
  cast: Cast,
  t: number,
  x: number,
  y: number,
  width: number,
) => {
  const done = Math.min(1, (t - cast.from) / Math.max(1, cast.to - cast.from));
  const height = width / 18;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
  ctx.fillRect(x - width / 2 - 1, y - 1, width + 2, height + 2);
  ctx.fillStyle = '#ffb347';
  ctx.fillRect(x - width / 2, y, width * done, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  drawText(ctx, cast.name, x, y + height + 2, '#ffd9a0');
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
  ctx.font = font(Math.max(7, Math.round(height * 0.55)));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  icons.forEach((icon) => {
    const image = gameIcon(icon.icon);
    if (!image) return;
    const width = (height * image.width) / image.height;
    ctx.drawImage(image, x, bottom - height, width, height);
    const middle = x + width / 2;
    const y = bottom - height * 0.2;
    drawText(ctx, String(icon.left), middle, y, '#ffffff', height * 0.15);
    x += width + 1;
  });
};

/** The last action, compared to the icons above the bar. */
export const LAST_USE_SCALE = 0.7;

export const gaugeOf = (actor: Actor, state: ActorState, t: number) =>
  state.life === 'left' ? undefined : limitGaugeAt(actor, t);
