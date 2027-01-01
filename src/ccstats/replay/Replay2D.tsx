import { t as tr } from '../lang';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import * as THREE from 'three';
import { Tooltip } from '../stats/imgui';
import { getJob, shortName } from '../stats/match';
import { getSettings } from '../stats/settings';
import { trackPointer } from '../utils';
import {
  CRYSTAL,
  LAST_USE_SCALE,
  drawBars,
  drawIconRow,
  drawLabel,
  drawText,
  font,
  gameIcon,
  gaugeOf,
  overheadAt,
  type ViewProps,
} from './draw';
import { newEffectPainter } from './effectPainter';
import { ELIXIR_ICON } from './icons';
import type { Actor } from './model';
import { clipArena, getModel, pictureOf, scaleOf } from './models';
import { isOn, itemsAt, type Item, type ItemOf, type Thing } from './scene';
import { middleOf, startView } from './terrain';
import { stateAt, type ActorState } from './track';

/** How much further than a player's edge a click can be. */
const HIT_PX = 6;
const BACKGROUND = '#0f1114';
const GONE = 'rgba(77, 77, 77, 0.7)';
const NAME_PX = 7;
const ARENA_PX = 4096;
const ARENA_YALMS = 256;
/** Ceilings above this are cut off. Same as on the website. */
const CEILING = 12;

/** World position of the middle, and pixels per yalm now and at the start. */
type View = { x: number; y: number; zoom: number; fit: number };

type Shown = { actor: Actor; state: ActorState; x: number; y: number };

const circle = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
) => {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
};

const stroke = (
  ctx: CanvasRenderingContext2D,
  color: string,
  width: number,
  opacity = 1,
) => {
  ctx.globalAlpha = opacity;
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.globalAlpha = 1;
};

const fill = (ctx: CanvasRenderingContext2D, color: string, opacity = 1) => {
  ctx.globalAlpha = opacity;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = 1;
};

const clamp = (v: number, low: number, high: number) =>
  Math.max(low, Math.min(high, v));

/** Of a player, in pixels. */
const radiusAt = (zoom: number) => clamp(zoom * 1.3, 10, 18);

/** Draws what's on the ground at a pixel. */
const drawCircle = (
  ctx: CanvasRenderingContext2D,
  item: ItemOf<'circle'>,
  x: number,
  y: number,
  zoom: number,
  modelOf: typeof getModel,
) => {
  const radius = item.radius * zoom;
  const isFilled = item.filledBy && modelOf(item.filledBy);
  circle(ctx, x, y, radius);
  if (!isFilled) fill(ctx, item.color, item.fill);
  if (item.edge && item.isThick) stroke(ctx, '#000000', 8, 0.67);
  const width = item.label ? 2.5 : 1.5;
  if (item.edge) stroke(ctx, item.color, item.isThick ? 5 : width, item.edge);
  if (item.label) drawLabel(ctx, item.label, x, y - radius - 9);
};

const drawThing = (
  ctx: CanvasRenderingContext2D,
  item: ItemOf<'thing'>,
  x: number,
  y: number,
  zoom: number,
  modelOf: typeof getModel,
) => {
  const radius = item.isSmall
    ? clamp(zoom * 0.8, 5, 9)
    : clamp(zoom * 1.2, 8, 13);
  const isDrawn = drawModel(ctx, item, x, y, zoom, modelOf);
  if (!isDrawn) {
    circle(ctx, x, y, radius);
    fill(ctx, item.color);
    stroke(ctx, '#000000', 1.5);
  }
  const text = item.text ?? (isDrawn ? '' : (item.name ?? '').slice(0, 2));
  drawLabel(ctx, text, x, y);
  if (item.holder)
    drawLabel(ctx, item.holder.text, x, y - radius - 8, item.holder.color);
};

const drawKit = (
  ctx: CanvasRenderingContext2D,
  item: ItemOf<'kit'>,
  x: number,
  y: number,
  zoom: number,
) => {
  const half = clamp(zoom * 1.1, 7, 12);
  const icon = gameIcon(ELIXIR_ICON);
  ctx.beginPath();
  ctx.rect(x - half, y - half, half * 2, half * 2);
  ctx.globalAlpha = item.left ? 0.35 : 1;
  if (icon) ctx.drawImage(icon, x - half, y - half, half * 2, half * 2);
  else fill(ctx, '#46a03f', item.left ? 0.35 : 1);
  stroke(ctx, item.left ? '#808080' : '#ffffff', 1);
  if (item.left) drawLabel(ctx, String(item.left), x, y);
  if (item.taker)
    drawLabel(ctx, item.taker.text, x, y - half - 8, item.taker.color);
};

const drawItem = (
  ctx: CanvasRenderingContext2D,
  item: Item,
  x: number,
  y: number,
  zoom: number,
  modelOf: typeof getModel,
) => {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(13, 'normal');
  switch (item.kind) {
    case 'circle':
      drawCircle(ctx, item, x, y, zoom, modelOf);
      break;
    case 'square': {
      const half = item.half * zoom;
      ctx.beginPath();
      ctx.rect(x - half, y - half, half * 2, half * 2);
      fill(ctx, item.color, item.fill);
      stroke(ctx, item.color, 1.5, item.edge);
      break;
    }
    case 'cross': {
      const half = item.half * zoom;
      const { width, height } = ctx.canvas;
      ctx.beginPath();
      ctx.rect(0, y - half, width, half * 2);
      ctx.rect(x - half, 0, half * 2, height);
      fill(ctx, item.color, item.fill);
      break;
    }
    case 'thing':
      drawThing(ctx, item, x, y, zoom, modelOf);
      break;
    case 'effect': {
      // The rest of the effects are drawn together, see effectPainter.
      const { model, turn } = item;
      drawModel(ctx, { model, turn }, x, y, zoom, modelOf);
      break;
    }
    case 'cast': {
      const radius = clamp(zoom * 1.2, 8, 13) + 6;
      circle(ctx, x, y, radius);
      stroke(ctx, '#ffffff', 2, 0.5);
      const top = -Math.PI / 2;
      ctx.beginPath();
      ctx.arc(x, y, radius, top, top + Math.PI * 2 * item.progress);
      stroke(ctx, '#e0453c', 3);
      const line = item.isSecond ? 13 : 0;
      drawLabel(ctx, item.text, x, y + radius + 10 + line);
      break;
    }
    case 'kit':
      drawKit(ctx, item, x, y, zoom);
      break;
    case 'text':
      ctx.font = font(NAME_PX, 'normal');
      drawLabel(ctx, item.text, x, y, item.color);
      break;
    default:
      item satisfies never;
  }
};

/** False if its model isn't here. */
const drawModel = (
  ctx: CanvasRenderingContext2D,
  { model: name, turn }: Pick<Thing, 'model' | 'turn'>,
  x: number,
  y: number,
  zoom: number,
  modelOf: typeof getModel,
) => {
  const model = modelOf(name);
  if (model?.kind !== 'still' || !model.picture) return false;
  const size = model.span * zoom * scaleOf(name, model, zoom);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-turn);
  ctx.drawImage(model.picture, -size / 2, -size / 2, size, size);
  ctx.restore();
  return true;
};

const drawPlayer = (
  ctx: CanvasRenderingContext2D,
  { actor, state, x, y }: Shown,
  radius: number,
  { time: { current: t }, selected, options }: ViewProps,
) => {
  const { life } = state;
  const { localPlayer } = getSettings().colors;
  const isSelected = actor === selected;
  const isMarked = isSelected || actor.isLocal;
  const color = life === 'alive' ? actor.color : GONE;
  if (life === 'alive') {
    // The way they face.
    const facing = state.at?.h ?? 0;
    const [dx, dy] = [Math.sin(facing), Math.cos(facing)];
    const back = radius * 0.6;
    ctx.beginPath();
    ctx.moveTo(x + dx * (radius + 7), y + dy * (radius + 7));
    ctx.lineTo(x + (dx + dy) * back, y + (dy - dx) * back);
    ctx.lineTo(x + (dx - dy) * back, y + (dy + dx) * back);
    fill(ctx, color);
  }
  circle(ctx, x, y, radius);
  fill(ctx, color);
  const job = gameIcon(getJob(actor.job)?.icon ?? 0);
  if (job) {
    const half = radius * 0.95;
    ctx.globalAlpha = life === 'alive' ? 1 : 0.5;
    ctx.drawImage(job, x - half, y - half, half * 2, half * 2);
    ctx.globalAlpha = 1;
  }
  stroke(ctx, isMarked ? localPlayer : '#000000', isMarked ? 2.5 : 1.5);
  if (isSelected) {
    circle(ctx, x, y, radius + 4);
    stroke(ctx, localPlayer, 1.5);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(NAME_PX, 'normal');
  if (life === 'left') drawText(ctx, tr('Left'), x, y, '#ffffff', 2);
  if (options.names || isMarked) {
    ctx.textBaseline = 'top';
    const name = shortName(actor.name);
    const text = life === 'dead' ? `${name} (${tr('KO')})` : name;
    drawLabel(ctx, text, x, y + radius + 2, isMarked ? localPlayer : '#ffffff');
  }

  const width = radius * 2.6;
  const left = x - width / 2;
  const bottom = y - radius - (life === 'alive' ? 1 : 3);
  const gauge = gaugeOf(actor, state, t);
  const bars = { x: left, bottom, width, scale: 1 };
  const top = drawBars(ctx, state, color, gauge, bars);
  if (life !== 'alive') return;
  const overhead = overheadAt(actor, t, options);
  const tall = clamp(radius * 1.152, 14.4, 20.4);
  drawIconRow(ctx, overhead, left - 1, top - 2, tall);
  if (!overhead.lastUse) return;
  const size = tall * LAST_USE_SCALE;
  ctx.drawImage(overhead.lastUse, x + width / 2 + 3, top - 1, size, size);
};

const useArenaPicture = ({ arena, terrain, isSimple }: ViewProps) =>
  useMemo(() => {
    if (!arena || isSimple) return undefined;
    const { x, y } = middleOf(terrain);
    clipArena(arena);
    const middle = new THREE.Vector3(x, CEILING, y);
    const canvas = pictureOf(arena, middle, ARENA_YALMS, ARENA_PX);
    return canvas && { canvas, x: x - ARENA_YALMS / 2, y: y - ARENA_YALMS / 2 };
  }, [arena, terrain, isSimple]);

const Replay2D = (props: ViewProps) => {
  const { terrain, isSimple } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>();
  const shown = useRef<Shown[]>([]);
  const [hint, setHint] = useState<{ x: number; y: number; text: string }>();
  const picture = useArenaPicture(props);
  const latest = useRef({ ...props, picture });
  latest.current = { ...props, picture };
  const modelOf = isSimple ? () => undefined : getModel;

  useEffect(() => {
    view.current = undefined;
  }, [terrain, props.resets]);

  const draw = (
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    painter: ReturnType<typeof newEffectPainter>,
  ) => {
    const { model, plan, time, selected, options } = latest.current;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    // Setting the size is slow, even to the same one.
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    const t = time.current;
    if (!view.current) {
      const start = startView(terrain, width, height);
      view.current = { ...start, fit: start.zoom };
    }
    const v = view.current;
    const { zoom } = v;
    const states = new Map(model.actors.map((a) => [a, stateAt(a.track, t)]));
    const followed = options.follow && selected && states.get(selected)?.at;
    if (followed) {
      v.x += (followed.x - v.x) * 0.2;
      v.y += (followed.y - v.y) * 0.2;
    }
    const toPixel = (at: { x: number; y: number }) => ({
      x: width / 2 + (at.x - v.x) * zoom,
      y: height / 2 + (at.y - v.y) * zoom,
    });

    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, width, height);
    const floor = latest.current.picture;
    if (floor) {
      const { x, y } = toPixel(floor);
      const size = ARENA_YALMS * zoom;
      ctx.drawImage(floor.canvas, x, y, size, size);
    } else {
      const { x, y } = toPixel({ x: plan.originX, y: plan.originY });
      const scale = zoom / plan.scale;
      ctx.drawImage(
        plan.picture,
        x,
        y,
        plan.picture.width * scale,
        plan.picture.height * scale,
      );
    }

    const crystal = model.crystal && states.get(model.crystal)?.at;
    if (crystal) {
      const { x, y } = toPixel(crystal);
      circle(ctx, x, y, zoom * 5);
      stroke(ctx, CRYSTAL, 1.5, 0.5);
      const isDrawn = drawModel(
        ctx,
        { model: 'crystal', turn: crystal.h },
        x,
        y,
        zoom,
        modelOf,
      );
      if (!isDrawn) {
        const size = Math.max(8, zoom * 1.8);
        ctx.beginPath();
        ctx.moveTo(x, y - size);
        ctx.lineTo(x + size * 0.7, y);
        ctx.lineTo(x, y + size);
        ctx.lineTo(x - size * 0.7, y);
        ctx.closePath();
        fill(ctx, CRYSTAL);
        stroke(ctx, '#ffffff', 1.5);
      }
    }

    const items = itemsAt(model, t, options);
    const effects = items
      .filter((item) => item.kind === 'effect')
      .filter((item) => modelOf(item.model)?.kind === 'effect');
    if (effects.length > 0) {
      const size = Math.max(width, height);
      const drawn = painter.draw(
        effects,
        v.x,
        v.y,
        size / zoom,
        Math.round(size * ratio),
      );
      const [x, y] = [(width - size) / 2, (height - size) / 2];
      if (drawn) ctx.drawImage(drawn, x, y, size, size);
    }
    items.forEach((item) => {
      const { x, y } = toPixel(item);
      drawItem(ctx, item, x, y, zoom, modelOf);
    });

    const radius = radiusAt(zoom);
    const rank = ({ actor, state }: Shown) => {
      if (actor === selected) return 2;
      return state.life === 'left' ? 0 : 1;
    };
    shown.current = model.players
      .flatMap((actor) => {
        const state = states.get(actor);
        return state?.at ? [{ actor, state, ...toPixel(state.at) }] : [];
      })
      .sort((a, b) => rank(a) - rank(b));
    shown.current.forEach((player) =>
      drawPlayer(ctx, player, radius, latest.current),
    );
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return undefined;
    const painter = newEffectPainter();
    let frame = 0;
    const next = () => {
      frame = requestAnimationFrame(next);
      drawRef.current(canvas, ctx, painter);
    };
    next();
    // React's wheel listener is passive and can't stop the page from scrolling.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = view.current;
      if (!v) return;
      const box = canvas.getBoundingClientRect();
      const dx = e.clientX - box.left - box.width / 2;
      const dy = e.clientY - box.top - box.height / 2;
      const zoom = clamp(
        v.zoom * 1.2 ** (-e.deltaY / 100),
        v.fit / 2,
        v.fit * 12,
      );
      // Keeps what's under the mouse there.
      view.current = {
        x: v.x + dx / v.zoom - dx / zoom,
        y: v.y + dy / v.zoom - dy / zoom,
        zoom,
        fit: v.fit,
      };
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener('wheel', onWheel);
      painter.dispose();
    };
  }, []);

  const showHint = (e: MouseEvent<HTMLCanvasElement>) => {
    const v = view.current;
    if (!v || e.buttons) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = v.x + (e.clientX - box.left - box.width / 2) / v.zoom;
    const y = v.y + (e.clientY - box.top - box.height / 2) / v.zoom;
    const least = 14 / v.zoom;
    const { model, time, options } = props;
    const item = itemsAt(model, time.current, options).findLast(
      (i) => i.tip && isOn(i, i.x - x, i.y - y, least),
    );
    setHint(
      item?.tip ? { x: e.clientX, y: e.clientY, text: item.tip } : undefined,
    );
  };

  const press = (e: MouseEvent<HTMLCanvasElement>) => {
    setHint(undefined);
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    let far = 0;
    trackPointer(
      (move) => {
        const v = view.current;
        far = Math.max(
          far,
          Math.hypot(move.clientX - e.clientX, move.clientY - e.clientY),
        );
        if (!v || far <= 3) return;
        if (props.options.follow) props.onDrag();
        v.x -= move.movementX / v.zoom;
        v.y -= move.movementY / v.zoom;
      },
      () => {
        if (far > 3) return;
        const [hit] = shown.current
          .map((p) => ({ ...p, far: Math.hypot(p.x - x, p.y - y) }))
          .filter(
            ({ far: away }) =>
              away < radiusAt(view.current?.zoom ?? 0) + HIT_PX,
          )
          .sort((a, b) => a.far - b.far);
        props.onSelect(hit?.actor);
      },
    );
  };

  return (
    <div className="relative size-full">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 size-full cursor-grab"
        onMouseDown={press}
        onMouseMove={showHint}
        onMouseLeave={() => setHint(undefined)}
      />
      {hint && <Tooltip {...hint}>{tr(hint.text)}</Tooltip>}
    </div>
  );
};

export default Replay2D;
