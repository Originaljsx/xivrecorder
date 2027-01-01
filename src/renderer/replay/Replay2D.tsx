import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import * as THREE from 'three';
import { ImButton, Tooltip } from '../stats/imgui';
import { trackPointer } from '../utils';
import { shortName } from '../stats/match';
import {
  CRYSTAL,
  DAMAGE,
  EFFECT_MS,
  HEAL,
  LAST_USE_SCALE,
  SELECT,
  TRAIL_GAP,
  TRAIL_MS,
  drawBars,
  drawCast,
  drawIconRow,
  drawJob,
  drawText,
  font,
  gameIcon,
  gaugeOf,
  overheadAt,
  shortNumber,
  type ViewProps,
} from './draw';
import { newEffectPainter } from './effectPainter';
import { ELIXIR_ICON } from './icons';
import type { Actor } from './model';
import { clipArena, getModel, pictureOf, scaleOf } from './models';
import { isOn, itemsAt, type Item, type ItemOf, type Thing } from './scene';
import { middleOf, startView } from './terrain';
import { positionAt, spansAt, stateAt, type ActorState } from './track';

/** How close a click has to be to a player. */
const HIT_PX = 16;
const BACKGROUND = '#101114';
const ARENA_PX = 4096;
const ARENA_YALMS = 256;
/** Ceilings above this are cut off. Same as on the website. */
const CEILING = 12;

/** World position of the middle, and pixels per yalm. */
type View = { x: number; y: number; zoom: number };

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

const line = (
  ctx: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
) => {
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
};

const clamp = (v: number, low: number, high: number) =>
  Math.max(low, Math.min(high, v));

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
  if (item.isThick) stroke(ctx, '#000000', 8, 0.67);
  if (item.edge) stroke(ctx, item.color, item.isThick ? 5 : 2, item.edge);
  if (item.label) drawText(ctx, item.label, x, y - radius - 9);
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
  drawText(ctx, text, x, y);
  if (item.holder)
    drawText(ctx, item.holder.text, x, y - radius - 8, item.holder.color);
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
  if (item.left) drawText(ctx, String(item.left), x, y);
  if (item.taker)
    drawText(ctx, item.taker.text, x, y - half - 7, item.taker.color);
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
  ctx.font = font(10);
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
      drawText(ctx, item.text, x, y + radius + 10 + (item.isSecond ? 13 : 0));
      break;
    }
    case 'kit':
      drawKit(ctx, item, x, y, zoom);
      break;
    case 'text':
      drawText(ctx, item.text, x, y, item.color);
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
  const isSelected = actor === selected;
  const isMarked = isSelected || actor.isLocal;
  ctx.globalAlpha = life === 'alive' ? 1 : 0.45;
  if (life === 'alive') {
    // The way they face.
    const angle = Math.PI / 2 - (state.at?.h ?? 0);
    const corner = (away: number, side: number) =>
      [
        x + Math.cos(angle + side) * away,
        y + Math.sin(angle + side) * away,
      ] as const;
    ctx.beginPath();
    ctx.moveTo(...corner(radius + 7, 0));
    ctx.lineTo(...corner(radius * 0.9, 0.67));
    ctx.lineTo(...corner(radius * 0.9, -0.67));
    ctx.closePath();
    ctx.fillStyle = actor.color;
    ctx.fill();
  }
  drawJob(ctx, actor, life, x, y, radius);
  circle(ctx, x, y, radius);
  ctx.lineWidth = isSelected ? 2.5 : 1.5;
  ctx.strokeStyle = isMarked ? SELECT : '#0b0b0b';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(6, '600');
  ctx.globalAlpha = 1;
  if (life === 'left') drawText(ctx, 'Left', x, y, '#ffffff', 2);
  if (life === 'dead') {
    const arm = radius * 0.6;
    line(ctx, { x: x - arm, y: y - arm }, { x: x + arm, y: y + arm });
    ctx.moveTo(x + arm, y - arm);
    ctx.lineTo(x - arm, y + arm);
    stroke(ctx, DAMAGE, 2);
  }
  let below = y + radius + 3;
  if (options.names || isSelected) {
    ctx.textBaseline = 'top';
    const color = isMarked ? SELECT : '#ffffff';
    drawText(ctx, shortName(actor.name), x, below, color, 2);
    below += 8;
  }

  const width = radius * 2.6;
  const left = x - width / 2;
  const gauge = gaugeOf(actor, state, t);
  const bars = { x: left, bottom: y - radius - 1, width, size: 4 };
  const top = drawBars(ctx, state, actor.barColor, gauge, bars);
  if (life !== 'alive') return;
  const overhead = overheadAt(actor, t, options);
  const tall = Math.max(14.4, radius * 1.152);
  drawIconRow(ctx, overhead, left - 1, top - 2, tall);
  if (overhead.lastUse) {
    const size = tall * LAST_USE_SCALE;
    ctx.drawImage(overhead.lastUse, x + width / 2 + 3, top, size, size);
  }
  const [cast] = spansAt(actor.casts, t);
  ctx.font = font(11, 'normal');
  if (cast) drawCast(ctx, cast, t, x, below + 1, 54);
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

  const resetView = () => {
    view.current = undefined;
  };
  useEffect(resetView, [terrain]);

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
    const v = (view.current ??= startView(terrain, width, height));
    const { zoom } = v;
    const states = new Map(model.actors.map((a) => [a, stateAt(a.track, t)]));
    const followed = options.follow && selected && states.get(selected)?.at;
    if (followed) {
      v.x += (followed.x - v.x) * 0.15;
      v.y += (followed.y - v.y) * 0.15;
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
      stroke(ctx, CRYSTAL, 1, 0.35);
      const isDrawn = drawModel(
        ctx,
        { model: 'crystal', turn: crystal.h },
        x,
        y,
        zoom,
        modelOf,
      );
      if (!isDrawn) {
        const size = Math.max(7, zoom * 1.6);
        ctx.beginPath();
        ctx.moveTo(x, y - size);
        ctx.lineTo(x + size * 0.7, y);
        ctx.lineTo(x, y + size);
        ctx.lineTo(x - size * 0.7, y);
        ctx.closePath();
        fill(ctx, CRYSTAL);
        stroke(ctx, '#ffffff', 1);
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

    if (options.trails) {
      model.players
        .filter((actor) => states.get(actor)?.life === 'alive')
        .forEach((actor) => {
          let last = { x: Infinity, y: Infinity };
          ctx.beginPath();
          for (let back = TRAIL_MS; back >= 0; back -= 200) {
            const at = positionAt(actor.track, t - back);
            if (!at) continue;
            const { x, y } = toPixel(at);
            const isJump = Math.hypot(at.x - last.x, at.y - last.y) > TRAIL_GAP;
            if (isJump) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
            last = at;
          }
          stroke(ctx, actor.color, 2, 0.45);
        });
    }

    model.players.forEach((actor) => {
      const state = states.get(actor);
      const target = model.actors[state?.target ?? -1];
      const to = target && states.get(target)?.at;
      const isSelected = actor === selected;
      if (!options.targets && !isSelected) return;
      if (state?.life !== 'alive' || !state.at || !to || target === actor)
        return;
      line(ctx, toPixel(state.at), toPixel(to));
      ctx.setLineDash(isSelected ? [6, 4] : [2, 5]);
      if (isSelected) stroke(ctx, SELECT, 1.5, 0.9);
      else stroke(ctx, actor.color, 1, 0.5);
      ctx.setLineDash([]);
    });

    const hits = options.effects
      ? model.actions
          .filter((a) => a.t <= t && a.t > t - EFFECT_MS)
          .flatMap((a) => {
            const by = model.actors[a.s];
            const from = by && states.get(by)?.at;
            const age = (t - a.t) / EFFECT_MS;
            return a.g.flatMap(([index = -1, amount = 0, kind]) => {
              const target = model.actors[index];
              const to = target && states.get(target)?.at;
              if (!kind || !to) return [];
              const color = kind === 1 ? DAMAGE : HEAL;
              const sign = kind === 1 ? '' : '+';
              const text = amount > 0 ? sign + shortNumber(amount) : '';
              const source = target === by ? undefined : from;
              return [{ from: source, to, color, text, age, side: a.t % 7 }];
            });
          })
      : [];
    hits.forEach(({ from, to, color, age }) => {
      if (!from) return;
      line(ctx, toPixel(from), toPixel(to));
      stroke(ctx, color, 2, (1 - age) * 0.85);
    });

    const radius = clamp(zoom * 1.1, 9, 15);
    const rank = ({ actor, state }: Shown) => {
      if (actor === selected) return 2;
      return state.life === 'alive' ? 1 : 0;
    };
    // The ones in front are last.
    shown.current = model.players
      .flatMap((actor) => {
        const state = states.get(actor);
        return state?.at ? [{ actor, state, ...toPixel(state.at) }] : [];
      })
      .sort((a, b) => rank(a) - rank(b));
    shown.current.forEach((player) =>
      drawPlayer(ctx, player, radius, latest.current),
    );

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(12);
    hits.forEach(({ to, text, color, age, side }) => {
      const { x, y } = toPixel(to);
      ctx.globalAlpha = 1 - age * age;
      drawText(ctx, text, x + (side - 3) * 3, y - 22 - age * 20, color);
    });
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
      const zoom = clamp(v.zoom * Math.exp(-e.deltaY * 0.0015), 1, 40);
      // Keeps what's under the mouse there.
      view.current = {
        x: v.x + dx / v.zoom - dx / zoom,
        y: v.y + dy / v.zoom - dy / zoom,
        zoom,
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
        v.x -= move.movementX / v.zoom;
        v.y -= move.movementY / v.zoom;
      },
      () => {
        if (far > 3) return;
        const hit = shown.current.findLast(
          (p) => Math.hypot(p.x - x, p.y - y) <= HIT_PX,
        );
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
      {hint && <Tooltip {...hint}>{hint.text}</Tooltip>}
      <div className="absolute right-1.5 top-1.5">
        <ImButton tip="Back to the starting view" onClick={resetView}>
          Reset view
        </ImButton>
      </div>
    </div>
  );
};

export default Replay2D;
