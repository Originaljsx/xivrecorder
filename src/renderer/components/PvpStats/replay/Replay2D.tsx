import React, { useEffect, useRef, useState } from 'react';
import { ImButton, Tooltip } from '../imgui';
import {
  circleShown,
  ActorState,
  BOMB_FUSE_MS,
  BOMB_IMPACT_MS,
  BOMB_IMPACT_RADIUS,
  BOMB_LINE_HALF_WIDTH,
  BOMB_TELEGRAPH_MS,
  FEATHER_MS,
  GEYSER_FLASH_MS,
  GEYSER_HEAL_MS,
  GEYSER_RADIUS,
  KIT_RESPAWN_MS,
  SANDPITS,
  PURPLE_MS,
  TAKER_MS,
  TRICK_FLOOR_HALF,
  markerHeading,
  markerPosition,
  KIT_SPAWN_MS,
  firstEventAt,
  heatWaveAt,
  hoverSpots,
  kitCooldown,
  limitGaugeAt,
  FILLS_CIRCLE,
  limitModel,
  limitUsesAt,
  newActorState,
  onSpot,
  playerIconsAt,
  signIconsAt,
  sampleActor,
  samplePosition,
  spansAt,
  startView,
  tornadoTurn,
} from './replayModel';
import {
  CRYSTAL,
  DAMAGE,
  EFFECT_MS,
  HEAL,
  MP,
  SELECT,
  SHIELD,
  TRAIL_MS,
  ViewProps,
  drawIconRow,
  gameIcon,
  jobIconImage,
  kitIconImage,
  lastUseImage,
  limitGaugeColor,
  shortName,
  USE_SCALE,
  shortNumber,
} from './replayDraw';
import { thingScale } from './arenaScenery';
import { EFFECT_YALMS, effectPainter, PLACED_YALMS } from './effect';

const BG = '#101114';
const FONT = '11px "Segoe UI", Tahoma, sans-serif';
const NAME_FONT = '600 6px "Segoe UI", Tahoma, sans-serif';

const Replay2D = (props: ViewProps) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  /** World position of the view's center, and pixels per yalm. */
  const view = useRef({ cx: 0, cy: 0, zoom: 4, fitted: false });
  const [hint, setHint] = useState<{ x: number; y: number; text: string }>();
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  /** Screen positions in the last frame, for clicking. */
  const hits = useRef<{ index: number; x: number; y: number; r: number }[]>([]);

  const fit = () => {
    const wrap = wrapRef.current;
    const { terrain } = propsRef.current;
    if (!wrap || wrap.clientWidth === 0) return;
    const { x, y, zoom } = startView(
      terrain,
      wrap.clientWidth,
      wrap.clientHeight,
    );
    view.current = { cx: x, cy: y, zoom, fitted: true };
  };

  useEffect(() => {
    view.current.fitted = false;
  }, [props.terrain]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext('2d')!;
    const states: ActorState[] = [];
    const tmp = { x: 0, y: 0, z: 0, h: 0 };
    const effects = effectPainter();
    let raf = 0;
    const noop = () => {};

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const { model, arena, picture, things, timeRef, selected, options } =
        propsRef.current;
      const W = wrap.clientWidth;
      const H = wrap.clientHeight;
      if (W === 0 || H === 0) return;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(W * dpr))
        canvas.width = Math.round(W * dpr);
      if (canvas.height !== Math.round(H * dpr)) {
        canvas.height = Math.round(H * dpr);
      }
      if (!view.current.fitted) fit();
      const v = view.current;
      const t = timeRef.current;

      while (states.length < model.actors.length) states.push(newActorState());
      model.actors.forEach((a) => sampleActor(a.actor, t, states[a.index]));

      if (options.follow && selected !== null && states[selected]?.seen) {
        v.cx += (states[selected].x - v.cx) * 0.15;
        v.cy += (states[selected].y - v.cy) * 0.15;
      }
      const sx = (x: number) => W / 2 + (x - v.cx) * v.zoom;
      const sy = (y: number) => H / 2 + (y - v.cy) * v.zoom;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      if (picture) {
        ctx.drawImage(
          picture.canvas,
          sx(picture.originX),
          sy(picture.originY),
          picture.size * v.zoom,
          picture.size * v.zoom,
        );
      } else if (arena) {
        ctx.drawImage(
          arena.picture ?? arena.canvas,
          sx(arena.originX),
          sy(arena.originY),
          (arena.canvas.width / arena.scale) * v.zoom,
          (arena.canvas.height / arena.scale) * v.zoom,
        );
      }

      /** False if its model isn't here, so it needs a marker. */
      const drawThing = (name: string, x: number, y: number, h: number) => {
        const thing = things?.get(name.toLowerCase());
        if (!thing?.picture) return false;
        const size = thing.span * v.zoom * thingScale(thing, v.zoom);
        ctx.save();
        ctx.translate(sx(x), sy(y));
        ctx.rotate(-h);
        ctx.drawImage(thing.picture, -size / 2, -size / 2, size, size);
        ctx.restore();
        return true;
      };

      // Crystal
      const crystal = model.crystal >= 0 ? states[model.crystal] : undefined;
      if (crystal?.seen) {
        const x = sx(crystal.x);
        const y = sy(crystal.y);
        ctx.beginPath();
        ctx.arc(x, y, v.zoom * 5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(127, 233, 255, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (
        crystal?.seen &&
        !drawThing('crystal', crystal.x, crystal.y, crystal.h)
      ) {
        const x = sx(crystal.x);
        const y = sy(crystal.y);
        const r = Math.max(7, v.zoom * 1.6);
        ctx.beginPath();
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r * 0.7, y);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - r * 0.7, y);
        ctx.closePath();
        ctx.fillStyle = CRYSTAL;
        ctx.shadowColor = CRYSTAL;
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = (
        x: number,
        y: number,
        text: string,
        color = '#ffffff',
        font = 'bold 10px "Segoe UI", Tahoma, sans-serif',
      ) => {
        ctx.font = font;
        ctx.fillStyle = '#000000';
        ctx.fillText(text, x + 1, y + 1.5);
        ctx.fillStyle = color;
        ctx.fillText(text, x, y + 0.5);
      };
      // Ground circles, below everything else.
      const circles = model.limitCircles.filter(
        (c) => circleShown(c, options) && t >= c.start && t < c.end,
      );
      const drawPlaced = (c: (typeof circles)[number], name: string) => {
        const thing = things?.get(name);
        if (!thing?.effect) return drawThing(name, c.x, c.y, 0);
        const drawn = effects.draw(
          thing.object,
          (t - c.start) / 1000,
          0,
          PLACED_YALMS,
        );
        if (!drawn) return false;
        const size = PLACED_YALMS * v.zoom;
        ctx.drawImage(
          drawn,
          sx(c.x) - size / 2,
          sy(c.y) - size / 2,
          size,
          size,
        );
        return true;
      };
      circles.forEach((c) => {
        const r = v.zoom * c.radius;
        const name = limitModel(c);
        const fills = FILLS_CIRCLE.includes(name);
        if (!fills || !drawPlaced(c, name)) {
          ctx.beginPath();
          ctx.arc(sx(c.x), sy(c.y), r, 0, Math.PI * 2);
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = c.color;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        if (!fills) drawThing(name, c.x, c.y, 0);
      });
      const uses = limitUsesAt(model, t, options);
      uses.forEach(({ use, x, y, turn, range }) => {
        const thing = things?.get(use.model);
        const wide = use.wide ?? EFFECT_YALMS;
        const drawn =
          thing &&
          effects.draw(thing.object, (t - use.start) / 1000, turn, wide);
        if (drawn) {
          const size = wide * v.zoom;
          ctx.drawImage(drawn, sx(x) - size / 2, sy(y) - size / 2, size, size);
        } else if (range) {
          ctx.beginPath();
          ctx.arc(sx(x), sy(y), v.zoom * range.radius, 0, Math.PI * 2);
          ctx.globalAlpha = 0.28;
          ctx.fillStyle = use.color;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      });
      circles.forEach((c) => {
        const r = v.zoom * c.radius;
        ctx.beginPath();
        ctx.arc(sx(c.x), sy(c.y), r, 0, Math.PI * 2);
        // Both teams' Mesotes are blue, so the edge has to tell them apart.
        const thick = limitModel(c) === 'mesotesfx';
        if (thick) {
          ctx.lineWidth = 8;
          ctx.strokeStyle = '#000a';
          ctx.stroke();
        }
        ctx.lineWidth = thick ? 5 : 2.5;
        ctx.strokeStyle = c.color;
        ctx.stroke();
        label(
          sx(c.x),
          sy(c.y) - r - 9,
          `${c.name} ${Math.ceil((c.end - t) / 1000)}s`,
        );
      });
      uses.forEach(({ use, x, y, range }) => {
        if (!range) return;
        const r = v.zoom * range.radius;
        ctx.beginPath();
        ctx.arc(sx(x), sy(y), r, 0, Math.PI * 2);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = use.color;
        ctx.stroke();
        label(sx(x), sy(y) - r - 9, use.name);
      });
      /** Drawn over the arena events and kits. */
      const onTop: (() => void)[] = [];

      // Arena events
      if (options.arena ?? true) {
        const small = Math.min(9, Math.max(5, v.zoom * 0.8));
        const big = Math.min(13, Math.max(8, v.zoom * 1.2));
        const dot = (x: number, y: number, r: number, fill: string) => {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#000000';
          ctx.stroke();
        };
        // Geysers in the middle of the sandpits. Healing circles are separate
        // markers.
        if (heatWaveAt(model, t) !== undefined) {
          SANDPITS.forEach(([gx, gy]) => {
            const drawn = drawThing('geyser', gx, gy, 0);
            ctx.beginPath();
            ctx.arc(
              sx(gx),
              sy(gy),
              Math.max(v.zoom * GEYSER_RADIUS, small),
              0,
              Math.PI * 2,
            );
            ctx.fillStyle = `rgba(224, 69, 60, ${drawn ? 0.19 : 0.5})`;
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = '#e0453c';
            ctx.stroke();
          });
        }
        (model.creatures ?? []).forEach((c) => {
          if (t < c.start || t > c.end) return;
          if (drawThing(c.kind, c.x, c.y, 0)) return;
          dot(sx(c.x), sy(c.y), big, '#804080');
          label(sx(c.x), sy(c.y), c.kind.slice(0, 2));
        });
        (model.markers ?? []).forEach((m) => {
          if (m.kind === 'Flip' && t < m.start && t >= m.start - PURPLE_MS) {
            const half = v.zoom * TRICK_FLOOR_HALF;
            ctx.fillStyle = 'rgba(160, 48, 224, 0.69)';
            ctx.fillRect(sx(m.x) - half, sy(m.y) - half, half * 2, half * 2);
          }
          if (t < m.start) return;
          if (m.kind === 'Cast') {
            // Ring that fills during the cast.
            if (t > m.end) return;
            const x = sx(m.x);
            const y = sy(m.y);
            const done = (t - m.start) / Math.max(1, m.end - m.start);
            // Area of effect.
            if (m.radius) {
              const rgb = m.by === 'Acutender' ? '80, 208, 80' : '224, 69, 60';
              ctx.beginPath();
              ctx.arc(x, y, v.zoom * m.radius, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(${rgb}, 0.16)`;
              ctx.fill();
              ctx.lineWidth = 1.5;
              ctx.strokeStyle = `rgba(${rgb}, 0.75)`;
              ctx.stroke();
            }
            ctx.lineWidth = 2;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
            ctx.beginPath();
            ctx.arc(x, y, big + 6, 0, Math.PI * 2);
            ctx.stroke();
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#e0453c';
            ctx.beginPath();
            ctx.arc(
              x,
              y,
              big + 6,
              -Math.PI / 2,
              -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, done)),
            );
            ctx.stroke();
            const name = m.label ?? '';
            label(
              x,
              // Both antlion casts are in the same spot.
              y + big + 16 + (name === 'Devour' ? 13 : 0),
              `${name} ${(Math.max(0, m.end - t) / 1000).toFixed(1)}s`,
            );
            return;
          }
          if (m.kind === 'GeyserCircle') {
            // Fills up, then flashes on heal.
            const heals = m.end + GEYSER_HEAL_MS;
            if (t > heals + GEYSER_FLASH_MS) return;
            const r = v.zoom * GEYSER_RADIUS;
            const k = Math.min(1, (t - m.start) / Math.max(1, heals - m.start));
            ctx.beginPath();
            ctx.arc(sx(m.x), sy(m.y), r * k, 0, Math.PI * 2);
            ctx.fillStyle =
              k < 1 ? 'rgba(64, 192, 255, 0.38)' : 'rgba(160, 224, 255, 0.75)';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(sx(m.x), sy(m.y), r, 0, Math.PI * 2);
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = '#40c0ff';
            ctx.stroke();
            return;
          }
          if (m.kind === 'Gold' && t > m.end) {
            if (m.holder && t < m.end + TAKER_MS) {
              label(
                sx(m.x),
                sy(m.y),
                shortName(m.holder.name),
                m.holder.color,
                NAME_FONT,
              );
            }
            return;
          }
          if (t > m.end + 300) return;
          const [px, py] = markerPosition(m, t);
          const x = sx(px);
          const y = sy(py);
          switch (m.kind) {
            case 'Bomb': {
              const fuse = m.start + BOMB_FUSE_MS - t;
              const impact = m.start + BOMB_IMPACT_MS - t;
              // Landing circle.
              if (impact > -400) {
                ctx.beginPath();
                ctx.arc(x, y, v.zoom * BOMB_IMPACT_RADIUS, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, 160, 48, ${impact > 0 ? 0.25 : 0.65})`;
                ctx.fill();
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = 'rgba(255, 160, 48, 0.75)';
                ctx.stroke();
              }
              // Cross explosion. Faint at first, stronger once the game shows
              // the telegraph.
              if (fuse > -600) {
                const half = v.zoom * BOMB_LINE_HALF_WIDTH;
                let alpha = 0.7;
                if (fuse > BOMB_TELEGRAPH_MS) alpha = 0.12;
                else if (fuse > 0) alpha = 0.3;
                ctx.fillStyle = `rgba(255, 160, 48, ${alpha})`;
                ctx.fillRect(0, y - half, W, half * 2);
                ctx.fillRect(x - half, 0, half * 2, H);
              }
              if (fuse > 0) {
                if (!drawThing(m.kind, px, py, 0)) dot(x, y, big, '#c02020');
                label(x, y, String(Math.ceil(fuse / 1000)));
              }
              break;
            }
            case 'TrickFloor': {
              // Flips 5s after being stepped on.
              const half = v.zoom * TRICK_FLOOR_HALF;
              ctx.lineWidth = 1.5;
              ctx.strokeStyle = 'rgba(232, 224, 200, 0.45)';
              ctx.strokeRect(x - half, y - half, half * 2, half * 2);
              break;
            }
            case 'Flip': {
              // Red, fading out.
              const half = v.zoom * TRICK_FLOOR_HALF;
              const fade = Math.min(
                1,
                Math.max(0, (m.end - t) / Math.max(1, m.end - m.start)),
              );
              ctx.fillStyle = `rgba(224, 32, 32, ${0.15 + 0.7 * fade})`;
              ctx.fillRect(x - half, y - half, half * 2, half * 2);
              ctx.lineWidth = 2;
              ctx.strokeStyle = '#ffffff';
              ctx.strokeRect(x - half, y - half, half * 2, half * 2);
              break;
            }
            case 'BombOrb':
              if (!drawThing(m.kind, px, py, 0)) dot(x, y, small, '#ffa030');
              break;
            case 'Feather': {
              const launch = m.start + FEATHER_MS - t;
              // No path in older recordings.
              if (!m.path) break;
              onTop.push(() => {
                const drawn = drawThing(m.kind, px, py, 0);
                if (!drawn) dot(x, y, big, '#303030');
                if (launch > 0) label(x, y, String(Math.ceil(launch / 1000)));
                else if (!drawn) label(x, y, 'F');
                if (launch <= 0 && m.holder) {
                  label(x, y - big - 8, m.holder.name, m.holder.color);
                }
              });
              break;
            }
            case 'Tornado':
              if (!drawThing(m.kind, px, py, tornadoTurn(t)))
                dot(x, y, big, 'rgba(192, 192, 192, 0.75)');
              break;
            case 'SwiftOrb':
              onTop.push(() => {
                if (!drawThing(m.kind, px, py, 0)) dot(x, y, small, '#50d050');
              });
              break;
            case 'Gold':
              if (!drawThing(m.kind, px, py, 0)) dot(x, y, small, '#f0d830');
              break;
            default: {
              // Hide until they start moving.
              if (Math.hypot(px - m.x, py - m.y) < 3) break;
              if (drawThing(m.kind, px, py, markerHeading(m, t))) break;
              const text: Record<string, string> = {
                Yojimbo: 'Yo',
                Onmyoji: 'On',
              };
              dot(x, y, big, '#804080');
              label(x, y, text[m.kind] ?? '?');
            }
          }
        });
      }

      // Medicine kits
      if (
        (options.kits ?? true) &&
        model.kits &&
        t >= model.start + KIT_SPAWN_MS
      ) {
        const r = Math.min(12, Math.max(7, v.zoom * 1.1));
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        model.kits.forEach((kit) => {
          const x = sx(kit.x);
          const y = sy(kit.y);
          const left = kitCooldown(kit, t);
          const icon = kitIconImage();
          if (icon) {
            // Dimmed on cooldown.
            ctx.globalAlpha = left > 0 ? 0.35 : 1;
            ctx.drawImage(icon, x - r, y - r, r * 2, r * 2);
            ctx.globalAlpha = 1;
            ctx.lineWidth = 1;
            ctx.strokeStyle = left > 0 ? '#808080' : '#ffffff';
            ctx.strokeRect(x - r, y - r, r * 2, r * 2);
          } else {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fillStyle = left > 0 ? 'rgba(48, 48, 48, 0.75)' : '#46a03f';
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = left > 0 ? '#808080' : '#ffffff';
            ctx.stroke();
          }
          if (left <= 0) return;
          ctx.font = 'bold 10px "Segoe UI", Tahoma, sans-serif';
          ctx.fillStyle = '#000000';
          ctx.fillText(String(Math.ceil(left)), x + 1, y + 1.5);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(String(Math.ceil(left)), x, y + 0.5);
          // Show who picked it up for 5s.
          if (KIT_RESPAWN_MS / 1000 - left < TAKER_MS / 1000) {
            const taken = [...kit.pickups].reverse().find((p) => p.t <= t);
            if (taken) {
              ctx.font = FONT;
              ctx.fillStyle = '#000000';
              ctx.fillText(taken.name, x + 1, y - r - 7 + 1);
              ctx.fillStyle = taken.color;
              ctx.fillText(taken.name, x, y - r - 7);
            }
          }
        });
      }

      onTop.forEach((draw) => draw());

      // Trails
      if (options.trails) {
        model.players.forEach((i) => {
          const a = model.actors[i];
          if (states[i].dead || !states[i].seen) return;
          ctx.beginPath();
          let px = NaN;
          let py = NaN;
          for (let back = TRAIL_MS; back >= 0; back -= 200) {
            if (!samplePosition(a.actor, t - back, tmp)) continue;
            const jump = Math.hypot(tmp.x - px, tmp.y - py) > 12;
            if (Number.isNaN(px) || jump) ctx.moveTo(sx(tmp.x), sy(tmp.y));
            else ctx.lineTo(sx(tmp.x), sy(tmp.y));
            px = tmp.x;
            py = tmp.y;
          }
          ctx.strokeStyle = a.color;
          ctx.globalAlpha = 0.45;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.globalAlpha = 1;
        });
      }

      // Target lines
      model.players.forEach((i) => {
        const s = states[i];
        const mine = i === selected;
        if ((!options.targets && !mine) || s.dead || !s.seen) return;
        const g = s.target >= 0 ? states[s.target] : undefined;
        if (!g?.seen || s.target === i) return;
        ctx.beginPath();
        ctx.moveTo(sx(s.x), sy(s.y));
        ctx.lineTo(sx(g.x), sy(g.y));
        ctx.setLineDash(mine ? [6, 4] : [2, 5]);
        ctx.strokeStyle = mine ? SELECT : model.actors[i].color;
        ctx.globalAlpha = mine ? 0.9 : 0.5;
        ctx.lineWidth = mine ? 1.5 : 1;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      });

      // Action lines
      const numbers: [number, number, string, string, number][] = [];
      if (options.effects) {
        const acts = model.actions;
        for (let i = firstEventAt(acts, t - EFFECT_MS); i < acts.length; i++) {
          const a = acts[i];
          if (a.t > t) break;
          const age = (t - a.t) / EFFECT_MS;
          const src = a.s >= 0 ? states[a.s] : undefined;
          a.g.forEach(([gi, amount, kind]) => {
            const g = states[gi];
            if (!kind || !g?.seen) return;
            const color = kind === 1 ? DAMAGE : HEAL;
            if (src?.seen && gi !== a.s) {
              ctx.beginPath();
              ctx.moveTo(sx(src.x), sy(src.y));
              ctx.lineTo(sx(g.x), sy(g.y));
              ctx.strokeStyle = color;
              ctx.globalAlpha = (1 - age) * 0.85;
              ctx.lineWidth = 2;
              ctx.stroke();
              ctx.globalAlpha = 1;
            }
            if (amount > 0) {
              numbers.push([
                sx(g.x) + ((a.t % 7) - 3) * 3,
                sy(g.y) - 22 - age * 20,
                `${kind === 2 ? '+' : ''}${shortNumber(amount)}`,
                color,
                1 - age * age,
              ]);
            }
          });
        }
      }

      // Players
      const R = Math.max(9, Math.min(15, v.zoom * 1.1));
      const order = [...model.players].sort(
        (a, b) =>
          Number(a === selected) - Number(b === selected) ||
          Number(states[b].dead) - Number(states[a].dead),
      );
      hits.current = [];
      const tall = Math.max(14.4, R * 1.152);
      ctx.font = FONT;
      ctx.textAlign = 'center';
      order.forEach((i) => {
        const a = model.actors[i];
        const s = states[i];
        if (!s.seen) return;
        const x = sx(s.x);
        const y = sy(s.y);
        hits.current.push({ index: i, x, y, r: R + 4 });
        ctx.globalAlpha = s.dead ? 0.45 : 1;

        if (!s.dead) {
          // Facing
          const hx = Math.sin(s.h);
          const hy = Math.cos(s.h);
          ctx.beginPath();
          ctx.moveTo(x + hx * (R + 7), y + hy * (R + 7));
          ctx.lineTo(
            x + hy * R * 0.55 + hx * R * 0.7,
            y - hx * R * 0.55 + hy * R * 0.7,
          );
          ctx.lineTo(
            x - hy * R * 0.55 + hx * R * 0.7,
            y + hx * R * 0.55 + hy * R * 0.7,
          );
          ctx.closePath();
          ctx.fillStyle = a.color;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.fillStyle = s.dead ? '#3a3a3a' : a.color;
        ctx.fill();
        const icon = jobIconImage(a.job, noop);
        if (icon) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(x, y, R - 2, 0, Math.PI * 2);
          ctx.clip();
          const d = (R - 2) * 2 * 1.18;
          ctx.drawImage(icon, x - d / 2, y - d / 2, d, d);
          ctx.restore();
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.textBaseline = 'middle';
          ctx.font = 'bold 9px "Segoe UI", sans-serif';
          ctx.fillText(a.job ?? '?', x, y + 0.5);
          ctx.font = FONT;
        }
        ctx.beginPath();
        ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.lineWidth = i === selected ? 2.5 : 1.5;
        ctx.strokeStyle = i === selected || a.isLocal ? SELECT : '#0b0b0b';
        ctx.stroke();

        const gauge = limitGaugeAt(model, i, t);
        if (s.left) {
          ctx.globalAlpha = 1;
          ctx.font = NAME_FONT;
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#000000';
          ctx.strokeText('Left', x, y);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('Left', x, y);
          ctx.font = FONT;
          ctx.globalAlpha = 0.45;
        } else if (s.dead) {
          ctx.beginPath();
          ctx.moveTo(x - R * 0.6, y - R * 0.6);
          ctx.lineTo(x + R * 0.6, y + R * 0.6);
          ctx.moveTo(x + R * 0.6, y - R * 0.6);
          ctx.lineTo(x - R * 0.6, y + R * 0.6);
          ctx.strokeStyle = '#ff5a4d';
          ctx.lineWidth = 2;
          ctx.stroke();
          // Limit gauge is kept on death.
          if (gauge !== undefined) {
            const bw = R * 2.6;
            ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
            ctx.fillRect(x - bw / 2 - 1, y - R - 7, bw + 2, 4);
            ctx.fillStyle = limitGaugeColor(gauge);
            ctx.fillRect(x - bw / 2, y - R - 6, bw * gauge, 2);
          }
        } else {
          const extra = gauge === undefined ? 0 : 2.5;
          const bw = R * 2.6;
          const by = y - R - 8 - extra;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
          ctx.fillRect(x - bw / 2 - 1, by - 1, bw + 2, 8 + extra);
          if (gauge !== undefined) {
            ctx.fillStyle = limitGaugeColor(gauge);
            ctx.fillRect(x - bw / 2, by + 7, bw * gauge, 1.5);
          }
          const k = s.maxHp ? Math.min(1, s.hp / s.maxHp) : 0;
          ctx.fillStyle = a.barColor;
          ctx.fillRect(x - bw / 2, by, bw * k, 4);
          if (s.shield > 0) {
            ctx.fillStyle = SHIELD;
            ctx.fillRect(x - bw / 2, by, bw * Math.min(1, s.shield / 100), 2);
          }
          ctx.fillStyle = MP;
          ctx.fillRect(
            x - bw / 2,
            by + 4.5,
            bw * Math.min(1, s.mp / 10000),
            1.5,
          );
          const icons = playerIconsAt(model, i, t, {
            statuses: options.statuses ?? true,
            arena: options.arena ?? true,
            amps: options.amps,
          }).filter(({ icon: id }) => gameIcon(id));
          const signs = (options.signs ?? true) ? signIconsAt(model, i, t) : [];
          drawIconRow(ctx, icons, x - bw / 2 - 1, by - 2, tall, signs);
          const use =
            (options.uses ?? true) ? lastUseImage(model, i, t) : undefined;
          if (use) {
            const side = tall * USE_SCALE;
            ctx.drawImage(use, x + bw / 2 + 3, by - 1, side, side);
          }
          ctx.font = FONT;
        }

        let ty = y + R + 3;
        ctx.textBaseline = 'top';
        if (options.names || i === selected) {
          ctx.font = NAME_FONT;
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
          const label = shortName(a.name);
          ctx.strokeText(label, x, ty);
          ctx.fillStyle = a.isLocal || i === selected ? SELECT : '#ffffff';
          ctx.fillText(label, x, ty);
          ctx.font = FONT;
          ty += 8;
        }
        const cast = s.dead ? undefined : spansAt(model.casts[i], t)[0];
        if (cast) {
          const bw = 54;
          const k = (t - cast.from) / Math.max(1, cast.to - cast.from);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
          ctx.fillRect(x - bw / 2 - 1, ty, bw + 2, 5);
          ctx.fillStyle = '#ffb347';
          ctx.fillRect(x - bw / 2, ty + 1, bw * Math.min(1, k), 3);
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
          ctx.strokeText(cast.name, x, ty + 6);
          ctx.fillStyle = '#ffd9a0';
          ctx.fillText(cast.name, x, ty + 6);
        }
        ctx.globalAlpha = 1;
      });

      // Damage and heal numbers
      ctx.textAlign = 'center';
      ctx.font = 'bold 12px "Segoe UI", Tahoma, sans-serif';
      ctx.textBaseline = 'middle';
      numbers.forEach(([x, y, text, color, alpha]) => {
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
        ctx.strokeText(text, x, y);
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
      });
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      effects.dispose();
    };
  }, []);

  const local = (e: React.MouseEvent | WheelEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // React's wheel listener is passive and can't stop the page from scrolling.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = view.current;
      const p = local(e);
      const W = canvas.clientWidth;
      const H = canvas.clientHeight;
      const wx = v.cx + (p.x - W / 2) / v.zoom;
      const wy = v.cy + (p.y - H / 2) / v.zoom;
      v.zoom = Math.max(1, Math.min(40, v.zoom * Math.exp(-e.deltaY * 0.0015)));
      v.cx = wx - (p.x - W / 2) / v.zoom;
      v.cy = wy - (p.y - H / 2) / v.zoom;
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => canvas.removeEventListener('wheel', wheel);
  }, []);

  return (
    <div
      ref={wrapRef}
      style={{ position: 'relative', width: '100%', height: '100%' }}
    >
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          cursor: 'grab',
        }}
        onMouseDown={(e) => {
          drag.current = { ...local(e), moved: false };
          setHint(undefined);
        }}
        onMouseMove={(e) => {
          const d = drag.current;
          const p = local(e);
          if (!d) {
            const { model, timeRef, options } = propsRef.current;
            const v = view.current;
            const { clientWidth: W, clientHeight: H } = e.currentTarget;
            const wx = v.cx + (p.x - W / 2) / v.zoom;
            const wy = v.cy + (p.y - H / 2) / v.zoom;
            const spot = hoverSpots(model, timeRef.current, {
              arena: options.arena ?? true,
              kits: options.kits ?? true,
              lbs: options.lbs,
              abilities: options.abilities,
            })
              .reverse()
              .find((s) => onSpot(s, s.x - wx, s.y - wy, 14 / v.zoom));
            setHint(spot && { x: e.clientX, y: e.clientY, text: spot.text });
            return;
          }
          if (Math.hypot(p.x - d.x, p.y - d.y) > 3) d.moved = true;
          if (!d.moved) return;
          view.current.cx -= (p.x - d.x) / view.current.zoom;
          view.current.cy -= (p.y - d.y) / view.current.zoom;
          d.x = p.x;
          d.y = p.y;
        }}
        onMouseLeave={() => {
          drag.current = null;
          setHint(undefined);
        }}
        onMouseUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d || d.moved) return;
          const p = local(e);
          const hit = [...hits.current]
            .reverse()
            .find((h) => Math.hypot(h.x - p.x, h.y - p.y) <= h.r);
          props.onSelect(hit ? hit.index : null);
        }}
      />
      {hint && (
        <Tooltip x={hint.x} y={hint.y}>
          {hint.text}
        </Tooltip>
      )}
      <div style={{ position: 'absolute', right: 6, top: 6 }}>
        <ImButton tip="Back to the starting view" onClick={fit}>
          Reset view
        </ImButton>
      </div>
    </div>
  );
};

export default Replay2D;
