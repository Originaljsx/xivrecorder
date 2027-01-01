import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ImButton, Tooltip } from '../stats/imgui';
import { getJob, shortName } from '../stats/match';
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
  mpColor,
  overheadAt,
  type ViewProps,
} from './draw';
import { copyEffect, poseEffect } from './effect';
import type { FloorPlan } from './floorPlan';
import { ELIXIR_ICON, isGuarding } from './icons';
import type { Actor } from './model';
import {
  addLights,
  clipArena,
  disposeRenderer,
  getModel,
  newCanvas,
  newRenderer,
  scaleOf,
} from './models';
import { newPool } from './pool';
import { isOn, itemsAt, type Item, type ItemOf } from './scene';
import { heightAt, middleOf, startView, topAt, type Terrain } from './terrain';
import {
  positionAt,
  spansAt,
  stateAt,
  type ActorState,
  type Spot,
} from './track';

const BACKGROUND = 0x0d0e12;
/** Starting angle, in radians. Same as on the website. */
const TILT = 0.9;
/** Larger than life so they're visible from far away. */
const PAWN_SCALE = 2.2;
const DOWN = -Math.PI / 2;
/** Yalms between a model and its label. */
const LABEL_GAP = 0.6;
/** Yalms of scenery to keep above the highest point a player stood on. */
const ROOF_HEADROOM = 7;

/** The map draped over the heights learned from the players. */
const newFloor = (t: Terrain, plan: FloorPlan) => {
  const [width, depth] = [t.w * t.cell, t.h * t.cell];
  const middle = middleOf(t);
  const geometry = new THREE.PlaneGeometry(width, depth, width, depth)
    .rotateX(DOWN)
    .translate(middle.x, 0, middle.y);
  const { position, uv } = geometry.attributes;
  const shades: number[] = [];
  for (let i = 0; position && uv && i < position.count; i += 1) {
    const [x, y] = [position.getX(i), position.getZ(i)];
    const z = heightAt(t, x, y);
    position.setY(i, z);
    uv.setXY(
      i,
      ((x - plan.originX) * plan.scale) / plan.canvas.width,
      1 - ((y - plan.originY) * plan.scale) / plan.canvas.height,
    );
    // Lighter is higher.
    const shade = 0.85 + (0.9 * (z - t.minZ)) / Math.max(1, t.maxZ - t.minZ);
    shades.push(shade, shade, shade);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  geometry.computeVertexNormals();
  const map = new THREE.CanvasTexture(plan.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 16;
  const material = new THREE.MeshStandardMaterial({
    map,
    alphaTest: 0.5,
    vertexColors: true,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  // The map is too dark for lighting to show.
  material.color.setScalar(2.2);
  const grid = new THREE.GridHelper(width * 2, 60, 0x1c2030, 0x151823);
  grid.position.set(middle.x, t.minZ - 6, middle.y);
  return new THREE.Group().add(new THREE.Mesh(geometry, material), grid);
};

const flatMaterial = () =>
  new THREE.MeshBasicMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
const newFlat = (geometry: THREE.BufferGeometry) => {
  const mesh = new THREE.Mesh(geometry, flatMaterial());
  mesh.frustumCulled = false;
  return mesh;
};
type Flat = ReturnType<typeof newFlat>;

const setColor = (
  { material }: Flat,
  color: string | number,
  opacity: number,
) => {
  material.color.set(color);
  material.opacity = opacity;
};

const RING_POINTS = 64;
const RING_ROWS = 12;

/** Moves the points of a ring so that it follows the ground. */
const drape = (
  { geometry }: Flat,
  terrain: Terrain,
  x: number,
  y: number,
  inner: number,
  outer: number,
) => {
  const { position } = geometry.attributes;
  for (let i = 0; position && i < position.count; i += 1) {
    const angle = ((i % (RING_POINTS + 1)) / RING_POINTS) * Math.PI * 2;
    const row = Math.floor(i / (RING_POINTS + 1)) / RING_ROWS;
    const far = inner + (outer - inner) * row;
    const px = x + Math.sin(angle) * far;
    const py = y + Math.cos(angle) * far;
    position.setXYZ(i, px, heightAt(terrain, px, py) + 0.3, py);
  }
  if (position) position.needsUpdate = true;
};

/** Text or a picture that always faces the camera, at the same size. */
const newSprite = (width: number, height: number, size: number) => {
  const canvas = newCanvas(width, height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthTest: false }),
  );
  sprite.scale.set(size, (size * height) / width, 1);
  sprite.center.set(0.5, 0);
  let drawn = '';
  return {
    sprite,
    /** Only if `key` changed. */
    draw: (key: string, paint: (ctx: CanvasRenderingContext2D) => void) => {
      const ctx = canvas.getContext('2d');
      if (key === drawn || !ctx) return;
      drawn = key;
      ctx.clearRect(0, 0, width, height);
      paint(ctx);
      map.needsUpdate = true;
    },
  };
};

const TEXT_W = 384;
const TEXT_H = 64;
/** Of the whole view. */
const TEXT_SIZE = 0.165;

/** Sprites with a line of text, or an icon. */
const newLabels = (scene: THREE.Scene) => {
  const sprites = new Map<THREE.Object3D, ReturnType<typeof newSprite>>();
  const pool = newPool(scene, () => {
    const label = newSprite(TEXT_W, TEXT_H, TEXT_SIZE);
    label.sprite.renderOrder = 11;
    sprites.set(label.sprite, label);
    return label.sprite;
  });
  return {
    /** `row` is how many lines are below it. */
    show: (
      at: THREE.Vector3,
      text: string,
      { color = '#ffffff', row = 0, icon = 0, isDim = false, scale = 1 } = {},
    ) => {
      const image = icon ? gameIcon(icon) : undefined;
      const sprite = pool.take('label');
      sprite.position.copy(at);
      sprite.center.y = -row;
      const width = TEXT_SIZE * scale;
      sprite.scale.set(width, (width * TEXT_H) / TEXT_W, 1);
      const key = [text, color, image?.src, isDim].join();
      sprites.get(sprite)?.draw(key, (ctx) => {
        if (image) {
          ctx.globalAlpha = isDim ? 0.4 : 1;
          ctx.drawImage(image, (TEXT_W - TEXT_H) / 2, 0, TEXT_H, TEXT_H);
          ctx.globalAlpha = 1;
        }
        ctx.font = font(34);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        drawText(ctx, text, TEXT_W / 2, TEXT_H / 2, color, 6);
      });
    },
    endFrame: pool.endFrame,
  };
};

/** Draws the items of a frame with objects from the last one. */
const newItemPainter = (
  scene: THREE.Scene,
  terrain: Terrain,
  modelOf: typeof getModel,
  camera: THREE.PerspectiveCamera,
  viewHeight: () => number,
) => {
  const rings = newPool(scene, () =>
    newFlat(new THREE.RingGeometry(0, 1, RING_POINTS, RING_ROWS)),
  );
  const squares = newPool(scene, () =>
    newFlat(new THREE.PlaneGeometry(1, 1).rotateX(DOWN)),
  );
  const balls = newPool(
    scene,
    () =>
      new THREE.Mesh(
        new THREE.SphereGeometry(1, 18, 12),
        new THREE.MeshStandardMaterial({ roughness: 0.5 }),
      ),
  );
  const models = newPool(
    scene,
    (name) => modelOf(name)?.object.clone() ?? new THREE.Group(),
  );
  const effects = newPool(scene, (name) =>
    copyEffect(modelOf(name)?.object ?? new THREE.Group()),
  );
  const labels = newLabels(scene);
  /** Height of the creatures, for the names of their casts. */
  const tops = new Map<string, number>();

  const ground = ({ x, y }: { x: number; y: number }, up = 0) =>
    new THREE.Vector3(x, heightAt(terrain, x, y) + up, y);

  /** The top of the model in yalms, undefined if it isn't here. */
  const showModel = (name: string, at: THREE.Vector3, turn: number) => {
    const model = modelOf(name);
    if (model?.kind !== 'still') return undefined;
    const lens =
      viewHeight() / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const scale = scaleOf(name, model, lens / camera.position.distanceTo(at));
    const object = models.take(name);
    object.position.copy(at);
    object.rotation.y = turn;
    object.scale.setScalar(scale);
    return model.top * scale;
  };

  const showRing = (
    { x, y }: { x: number; y: number },
    [inner, outer]: [number, number],
    color: string,
    opacity: number,
    /** Drawn over the models if it's not 0. */
    order = 0,
  ) => {
    const ring = rings.take('ring');
    drape(ring, terrain, x, y, inner, outer);
    setColor(ring, color, opacity);
    ring.renderOrder = order;
    ring.material.depthTest = order === 0;
  };

  const showSquare = (
    at: { x: number; y: number },
    width: number,
    depth: number,
    color: string,
    opacity: number,
  ) => {
    const square = squares.take('square');
    square.position.copy(ground(at, 0.25));
    square.scale.set(width, 1, depth);
    setColor(square, color, opacity);
  };

  const showCircle = (item: ItemOf<'circle'>) => {
    const { radius, color, edge, filledBy } = item;
    const isFilled = filledBy && modelOf(filledBy);
    if (item.fill && !isFilled) showRing(item, [0, radius], color, item.fill);
    if (item.isThick)
      showRing(item, [radius - 0.2, radius + 0.6], '#000000', 0.95, 8);
    const width: [number, number] = item.isThick
      ? [radius - 0.05, radius + 0.45]
      : [radius - 0.25, radius];
    if (edge) showRing(item, width, color, edge, filledBy ? 9 : 0);
    if (item.label) labels.show(ground(item, 1.2), item.label, { scale: 1.4 });
  };

  const showEffect = (item: ItemOf<'effect'>) => {
    const { model: name, turn, x, y } = item;
    const model = modelOf(name);
    const at = ground(item);
    if (item.z !== undefined) at.y = item.z;
    // Flat ones would go through a slope.
    else if (model?.kind === 'effect') at.y = topAt(terrain, x, y, 5);
    if (model?.kind !== 'effect') {
      showModel(name, at, turn);
      return;
    }
    const object = effects.take(name);
    object.position.copy(at);
    object.rotation.y = turn;
    poseEffect(object, item.seconds, camera);
  };

  const showThing = (item: ItemOf<'thing'>) => {
    const { color, isSmall, name, holder } = item;
    const at = ground(item);
    let top = showModel(item.model, at, item.turn);
    if (top === undefined) {
      const radius = isSmall ? 0.5 : 1.2;
      const ball = balls.take('ball');
      ball.position.copy(at).setY(at.y + radius + 0.4);
      ball.scale.setScalar(radius);
      ball.material.color.set(color);
      ball.material.emissive.set(color).multiplyScalar(0.55);
      top = radius * 2 + 0.4;
    }
    tops.set(item.model, top);
    const text = holder?.text ?? item.text ?? name;
    at.y += top + LABEL_GAP;
    if (text) labels.show(at, text, holder && { color: holder.color });
  };

  const showItem = (item: Item) => {
    switch (item.kind) {
      case 'circle':
        showCircle(item);
        break;
      case 'square':
        showSquare(item, item.half * 2, item.half * 2, item.color, item.fill);
        break;
      case 'cross':
        showSquare(item, 800, item.half * 2, item.color, item.fill);
        showSquare(item, item.half * 2, 800, item.color, item.fill);
        break;
      case 'effect':
        showEffect(item);
        break;
      case 'thing':
        showThing(item);
        break;
      case 'cast': {
        const top = tops.get(item.by) ?? 3;
        const at = ground(item, top + LABEL_GAP);
        showRing(item, [4.25, 5], '#e0453c', 1);
        labels.show(at, item.text, { row: item.isSecond ? 2 : 1 });
        break;
      }
      case 'kit': {
        const { left, taker } = item;
        const at = ground(item, 1);
        const up = gameIcon(ELIXIR_ICON) ? '' : 'Kit';
        labels.show(at, left ? String(left) : up, {
          icon: ELIXIR_ICON,
          isDim: left > 0,
          scale: 1.6,
        });
        if (taker) labels.show(at, taker.text, { color: taker.color, row: 1 });
        break;
      }
      case 'text':
        labels.show(ground(item, 1.4), item.text, { color: item.color });
        break;
      default:
        item satisfies never;
    }
  };

  return {
    showModel,
    show: (items: Item[]) => {
      items.forEach(showItem);
      [rings, squares, balls, models, effects, labels].forEach((pool) =>
        pool.endFrame(),
      );
    },
  };
};

const MAX_LINES = 160;

/** Lines between players, that fade. */
const newLines = (scene: THREE.Scene) => {
  const geometry = new THREE.BufferGeometry();
  const numbers = () =>
    new THREE.BufferAttribute(new Float32Array(MAX_LINES * 6), 3);
  const [position, color] = [numbers(), numbers()];
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  const lines = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }),
  );
  lines.frustumCulled = false;
  lines.renderOrder = 5;
  scene.add(lines);
  let used = 0;
  return {
    add: (from: Spot, to: Spot, hex: string, strength: number) => {
      if (used >= MAX_LINES * 2) return;
      const { r, g, b } = new THREE.Color(hex).multiplyScalar(strength);
      [from, to].forEach(({ x, y, z }) => {
        position.setXYZ(used, x, z + 1.6, y);
        color.setXYZ(used, r, g, b);
        used += 1;
      });
    },
    endFrame: () => {
      geometry.setDrawRange(0, used);
      position.needsUpdate = true;
      color.needsUpdate = true;
      used = 0;
    },
  };
};

const LABEL_W = 256;
const LABEL_H = 146;
/** Fraction of the view height. */
const LABEL_SIZE = 0.1;
/** From the top: the cast, the buff icons, the bars and the name. */
const BARS = { x: 43, bottom: 110, width: 170, size: 12 };
const NAME_Y = 128;
/** Fits 6 icons. */
const ICONS_W = 320;
const ICONS_H = 64;
/** Fraction of the view height. */
const ICON_SIZE = 0.0216;
const TRAIL_POINTS = 21;

const drawLabel = (
  ctx: CanvasRenderingContext2D,
  actor: Actor,
  state: ActorState,
  t: number,
  { selected, options }: ViewProps,
) => {
  const { life } = state;
  const isMarked = actor === selected || actor.isLocal;
  const cast = life === 'alive' ? spansAt(actor.casts, t)[0] : undefined;
  ctx.font = font(17, 'normal');
  if (cast) drawCast(ctx, cast, t, LABEL_W / 2, 6, 158);

  ctx.globalAlpha = life === 'alive' ? 1 : 0.55;
  ctx.font = font(11);
  const isNamed = options.names || actor === selected;
  const name = isNamed ? shortName(actor.name) : '';
  const width = name ? ctx.measureText(name).width + 6 : 0;
  const left = (LABEL_W - 30 - width) / 2;
  drawJob(ctx, actor, life, left + 15, NAME_Y, 15);
  ctx.font = font(11);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  drawText(ctx, name, left + 36, NAME_Y, isMarked ? SELECT : '#ffffff', 5);

  ctx.textAlign = 'center';
  ctx.font = font(life === 'left' ? 11 : 18);
  if (life === 'left') drawText(ctx, 'Left', LABEL_W / 2, 94, '#ffffff', 4);
  if (life === 'dead') drawText(ctx, 'KO', LABEL_W / 2, 94, DAMAGE, 4);
  ctx.globalAlpha = 1;
  const gauge = gaugeOf(actor, state, t);
  const top = drawBars(ctx, state, actor.barColor, gauge, BARS);
  const { lastUse } = overheadAt(actor, t, options);
  if (lastUse && life === 'alive') {
    const size = 48 * LAST_USE_SCALE;
    ctx.drawImage(lastUse, BARS.x + BARS.width + 5, top, size, size);
  }
};

const newPawn = (scene: THREE.Scene, actor: Actor) => {
  const color = new THREE.Color(actor.color);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.5, 0.9, 4, 12),
    material,
  );
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 10), material);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.15, 0.75);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1, 1.25, 32).rotateX(DOWN),
    new THREE.MeshBasicMaterial({ color: SELECT, side: THREE.DoubleSide }),
  );
  ring.position.y = 0.12;
  const guard = new THREE.Mesh(
    new THREE.SphereGeometry(1.45, 20, 14),
    new THREE.MeshBasicMaterial({
      color: 0xbfe6ff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  guard.position.y = 0.95;

  const label = newSprite(LABEL_W, LABEL_H, LABEL_SIZE);
  label.sprite.position.y = 2.5;
  label.sprite.renderOrder = 10;
  const iconsWidth = (ICON_SIZE * ICONS_W) / ICONS_H;
  const icons = newSprite(ICONS_W, ICONS_H, iconsWidth);
  icons.sprite.position.y = 2.5;
  icons.sprite.renderOrder = 11;
  // Above the HP bar, from its left edge, at any distance.
  icons.sprite.center.set(
    (0.34 * LABEL_SIZE) / iconsWidth,
    (-LABEL_SIZE * (LABEL_H - 82)) / LABEL_W / ICON_SIZE,
  );

  const group = new THREE.Group();
  group.scale.setScalar(PAWN_SCALE);
  group.add(body, nose, ring, guard, label.sprite, icons.sprite);

  const trail = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 }),
  );
  trail.frustumCulled = false;
  scene.add(group, trail);

  const updateTrail = (at: Spot, t: number) => {
    let last = at;
    // Newest first, so respawns just collapse the older points.
    const points = Array.from({ length: TRAIL_POINTS }, (_, i) => {
      const back = (i * TRAIL_MS) / (TRAIL_POINTS - 1);
      const next = positionAt(actor.track, t - back);
      if (next && Math.hypot(next.x - last.x, next.y - last.y) < TRAIL_GAP)
        last = next;
      return new THREE.Vector3(last.x, last.z + 0.25, last.y);
    });
    trail.geometry.setFromPoints(points);
  };

  return {
    actor,
    group,
    update: (state: ActorState, t: number, props: ViewProps) => {
      const { at, life } = state;
      const { selected, options } = props;
      const isAlive = life === 'alive';
      group.visible = Boolean(at);
      trail.visible = Boolean(at) && options.trails && isAlive;
      if (!at) return;
      group.position.set(at.x, at.z, at.y);
      group.rotation.y = at.h;
      const isLying = life === 'dead';
      body.rotation.x = isLying ? Math.PI / 2 : 0;
      body.position.y = isLying ? 0.5 : 0.95;
      material.color.set(isAlive ? color : 0x4a4a4a);
      nose.visible = isAlive;
      ring.visible = actor === selected || actor.isLocal;
      ring.scale.setScalar(actor === selected ? 1.25 : 1);
      guard.visible = isAlive && isGuarding(actor, t);
      if (trail.visible) updateTrail(at, t);

      const overhead = overheadAt(actor, t, options);
      icons.sprite.visible = isAlive;
      const loaded = [...overhead.signs, ...overhead.icons.map((i) => i.icon)]
        .map((icon) => Boolean(gameIcon(icon)))
        .join();
      icons.draw(JSON.stringify([overhead, loaded]), (ctx) =>
        drawIconRow(ctx, overhead, 0, ICONS_H - 4, ICONS_H - 8),
      );
      const cast = spansAt(actor.casts, t)[0];
      const key = [
        life,
        Math.round((state.hp / (state.maxHp || 1)) * 50),
        Math.round(state.mp / 500),
        mpColor(state.mp),
        state.shield,
        gaugeOf(actor, state, t)?.toFixed(2),
        cast && `${cast.name}${Math.floor((t - cast.from) / 100)}`,
        overhead.lastUse?.src,
        actor === selected,
        options.names,
        // It's drawn without its icon until that has loaded.
        Boolean(gameIcon(getJob(actor.job)?.icon ?? 0)),
      ];
      label.draw(key.join('|'), (ctx) =>
        drawLabel(ctx, actor, state, t, props),
      );
    },
  };
};

/** Undefined without WebGL. */
const newView = (
  wrap: HTMLElement,
  latest: { readonly current: ViewProps },
  roofHeight: number | undefined,
  setHint: (hint: Hint | undefined) => void,
) => {
  const renderer = newRenderer({});
  if (!renderer) return undefined;
  const { model, terrain, plan, arena, isSimple } = latest.current;
  const canvas = renderer.domElement;
  canvas.className = 'absolute inset-0 size-full';
  wrap.prepend(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKGROUND);
  scene.fog = new THREE.Fog(BACKGROUND, 300, 900);
  addLights(scene);
  if (arena) clipArena(arena, roofHeight);
  scene.add(arena ?? newFloor(terrain, plan));

  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 1500);
  const controls = new OrbitControls(camera, canvas);
  controls.dampingFactor = 0.12;
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.04;
  controls.minDistance = 6;
  controls.maxDistance = 400;
  const reset = (tilt: number) => {
    const height = Math.max(1, wrap.clientHeight);
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const look = { tilt, fov };
    const { x, y, zoom } = startView(terrain, wrap.clientWidth, height, look);
    const far = height / 2 / Math.tan(fov / 2) / zoom;
    controls.target.set(x, terrain.minZ, y);
    // Straight above, it wouldn't know which way is up.
    const south = Math.max(0.01, far * Math.cos(tilt));
    camera.position.set(x, terrain.minZ + far * Math.sin(tilt), y + south);
    controls.update();
  };
  reset(TILT);

  const modelOf = isSimple ? () => undefined : getModel;
  const painter = newItemPainter(
    scene,
    terrain,
    modelOf,
    camera,
    () => wrap.clientHeight,
  );
  const lines = newLines(scene);
  const pawns = model.players.map((actor) => newPawn(scene, actor));
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.7).scale(1, 1.5, 1),
    new THREE.MeshStandardMaterial({ color: CRYSTAL, emissive: CRYSTAL }),
  );
  const crystalRing = newFlat(
    new THREE.RingGeometry(4.8, 5.1, RING_POINTS).rotateX(DOWN),
  );
  setColor(crystalRing, CRYSTAL, 0.45);
  scene.add(crystal, crystalRing);

  const showCrystal = (at: Spot | undefined, t: number) => {
    crystalRing.visible = Boolean(at);
    crystal.visible = false;
    if (!at) return;
    crystalRing.position.set(at.x, at.z + 0.15, at.y);
    const ground = new THREE.Vector3(at.x, at.z, at.y);
    if (painter.showModel('crystal', ground, at.h) !== undefined) return;
    crystal.visible = true;
    crystal.position.copy(ground).setY(at.z + 3.2);
    crystal.rotation.y = t / 900;
  };

  const showLines = (states: Map<Actor, ActorState>, t: number) => {
    const { selected, options } = latest.current;
    model.players.forEach((actor) => {
      const state = states.get(actor);
      const target = model.actors[state?.target ?? -1];
      const to = target && states.get(target)?.at;
      if (state?.life !== 'alive' || !state.at || !to || target === actor)
        return;
      if (actor === selected) lines.add(state.at, to, SELECT, 1);
      else if (options.targets) lines.add(state.at, to, actor.color, 0.55);
    });
    if (options.effects)
      model.actions
        .filter((a) => a.t <= t && a.t > t - EFFECT_MS)
        .forEach((a) => {
          const by = model.actors[a.s];
          const from = by && states.get(by)?.at;
          a.g.forEach(([index = -1, , kind]) => {
            const target = model.actors[index];
            const to = target && states.get(target)?.at;
            if (!kind || !from || !to || target === by) return;
            const color = kind === 1 ? DAMAGE : HEAL;
            lines.add(from, to, color, 1 - (t - a.t) / EFFECT_MS);
          });
        });
    lines.endFrame();
  };

  let request = 0;
  const frame = () => {
    request = requestAnimationFrame(frame);
    const { time, selected, options } = latest.current;
    const { clientWidth: width, clientHeight: height } = wrap;
    if (!width || !height) return;
    const size = renderer.getSize(new THREE.Vector2());
    if (size.x !== width || size.y !== height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    const t = time.current;
    const states = new Map(model.actors.map((a) => [a, stateAt(a.track, t)]));
    showCrystal(model.crystal && states.get(model.crystal)?.at, t);
    pawns.forEach((pawn) => {
      const state = states.get(pawn.actor);
      if (state) pawn.update(state, t, latest.current);
    });
    showLines(states, t);
    painter.show(itemsAt(model, t, options));

    const followed = options.follow && selected && states.get(selected)?.at;
    if (followed) {
      const step = new THREE.Vector3(followed.x, followed.z + 1, followed.y)
        .sub(controls.target)
        .multiplyScalar(0.15);
      controls.target.add(step);
      camera.position.add(step);
    }
    controls.update();
    renderer.render(scene, camera);
  };
  frame();

  const rayOf = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 2 - 1;
    const y = 1 - ((e.clientY - box.top) / box.height) * 2;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
    return raycaster.ray;
  };
  const isUnder = (ray: THREE.Ray, item: Item) => {
    const height = heightAt(terrain, item.x, item.y);
    if (item.kind === 'circle' || item.kind === 'square') {
      const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height);
      const hit = ray.intersectPlane(ground, new THREE.Vector3());
      return hit !== null && isOn(item, item.x - hit.x, item.y - hit.z, 0);
    }
    const isTall = item.kind === 'thing' && item.name;
    const middle = height + (isTall ? 3 : 1.6);
    const point = new THREE.Vector3(item.x, middle, item.y);
    return ray.distanceToPoint(point) < (isTall ? 3.5 : 2);
  };
  const showHint = (e: PointerEvent) => {
    if (e.buttons) return;
    const ray = rayOf(e);
    const { time, options } = latest.current;
    const item = itemsAt(model, time.current, options).findLast(
      (i) => i.tip && isUnder(ray, i),
    );
    setHint(
      item?.tip ? { x: e.clientX, y: e.clientY, text: item.tip } : undefined,
    );
  };
  let down = { x: 0, y: 0 };
  const select = (e: PointerEvent) => {
    const isDrag = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4;
    if (isDrag || e.button !== 0) return;
    const ray = rayOf(e);
    const [nearest] = pawns
      .filter(({ group }) => group.visible)
      .map(({ actor, group: { position } }) => ({
        actor,
        far: ray.distanceToPoint(position.clone().setY(position.y + 1.4)),
      }))
      // Players are small on screen, so use a generous radius.
      .filter(({ far }) => far < 2.2 * PAWN_SCALE)
      .sort((a, b) => a.far - b.far);
    latest.current.onSelect(nearest?.actor);
  };
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY };
    setHint(undefined);
  });
  canvas.addEventListener('pointerup', select);
  canvas.addEventListener('pointermove', showHint);
  canvas.addEventListener('pointerleave', () => setHint(undefined));

  return {
    reset,
    dispose: () => {
      cancelAnimationFrame(request);
      controls.dispose();
      // Shared between views.
      if (arena) scene.remove(arena);
      disposeRenderer(renderer);
      canvas.remove();
    },
  };
};

type Hint = { x: number; y: number; text: string };

const Replay3D = (props: ViewProps & { hideRoof: boolean }) => {
  const { model, terrain, plan, arena, isSimple, hideRoof } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const latest = useRef<ViewProps>(props);
  latest.current = props;
  const view = useRef<ReturnType<typeof newView>>();
  const [hint, setHint] = useState<Hint>();

  useEffect(() => {
    if (!wrap.current) return undefined;
    // Cuts off the ceiling (Archeia Harmonias, Clockwork Castletown).
    const roof = hideRoof ? terrain.maxZ + ROOF_HEADROOM : undefined;
    view.current = newView(wrap.current, latest, roof, setHint);
    return () => view.current?.dispose();
  }, [model, terrain, plan, arena, isSimple, hideRoof]);

  return (
    <div ref={wrap} className="relative size-full">
      {hint && <Tooltip {...hint}>{hint.text}</Tooltip>}
      <div className="absolute right-1.5 top-1.5 flex gap-1">
        <ImButton
          tip="Look straight down"
          onClick={() => view.current?.reset(Math.PI / 2)}
        >
          Top
        </ImButton>
        <ImButton
          tip="Back to the default angle"
          onClick={() => view.current?.reset(TILT)}
        >
          Reset view
        </ImButton>
      </div>
    </div>
  );
};

export default Replay3D;
