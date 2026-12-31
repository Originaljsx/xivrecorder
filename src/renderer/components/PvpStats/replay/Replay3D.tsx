/**
 * Without the arena model, the floor is the map draped over heights learned
 * from player movement.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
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
  KIT_SPAWN_MS,
  SANDPITS,
  PURPLE_MS,
  PlayerIcon,
  TAKER_MS,
  TRICK_FLOOR_HALF,
  firstEventAt,
  heatWaveAt,
  heightAt,
  hoverSpots,
  kitCooldown,
  limitGaugeAt,
  FILLS_CIRCLE,
  limitModel,
  topAt,
  limitUsesAt,
  markerHeading,
  markerPosition,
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
import { addLights, thingScale } from './arenaScenery';
import { poseEffect, prepareEffect } from './effect';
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
  isGuard,
  jobIconImage,
  kitIconImage,
  lastUseImage,
  limitGaugeColor,
  shortName,
  USE_SCALE,
} from './replayDraw';

const BG = 0x0d0e12;
/** Starting angle, in radians. Same as on the website. */
const TILT = 0.9;
const MAX_SEGMENTS = 160;
const TRAIL_POINTS = 21;
/** Larger than life so they're visible from far away. */
const PAWN_SCALE = 2.2;
const LABEL_W = 256;
const LABEL_H = 146;
/** From the top: the cast, the buff icons, the bars and the name. */
const BARS_Y = 82;
const NAME_Y = 128;
/** Fraction of the view height. */
const LABEL_SIZE = 0.1;
/** Fraction of the view height. */
const ICON_SIZE = 0.0216;
/** Fits 6 icons. */
const ICONS_W = 320;
const ICONS_H = 64;

type Pawn = {
  index: number;
  group: THREE.Group;
  body: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  nose: THREE.Mesh;
  ring: THREE.Mesh;
  guard: THREE.Mesh;
  label: THREE.Sprite;
  icons: THREE.Sprite;
  iconsCanvas: HTMLCanvasElement;
  iconsTex: THREE.CanvasTexture;
  iconsKey: string;
  labelCanvas: HTMLCanvasElement;
  labelTex: THREE.CanvasTexture;
  labelKey: string;
  trail: THREE.Line;
  color: THREE.Color;
};

/** Yalms of scenery to keep above the highest point a player stood on. */
const ROOF_HEADROOM = 7;

const Replay3D = (props: ViewProps) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [hint, setHint] = useState<{ x: number; y: number; text: string }>();
  const resetRef = useRef<(top: boolean) => void>(() => {});
  const { model, arena, terrain, scenery, hideRoof } = props;

  useEffect(() => {
    const wrap = wrapRef.current!;
    const canvas = canvasRef.current!;
    const disposables: { dispose: () => void }[] = [];
    const own = <T extends { dispose: () => void }>(o: T) => {
      disposables.push(o);
      return o;
    };

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    } catch (e) {
      console.warn('[CCReplay] WebGL unavailable:', e);
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG);
    scene.fog = scenery
      ? new THREE.Fog(BG, 300, 900)
      : new THREE.Fog(BG, 220, 600);
    addLights(scene);

    const [bx0, by0, bx1, by1] = arena?.bounds ?? [
      terrain.minX,
      terrain.minY,
      terrain.minX + terrain.w * terrain.cell,
      terrain.minY + terrain.h * terrain.cell,
    ];
    const centerX = (bx0 + bx1) / 2;
    const centerY = (by0 + by1) / 2;
    const span = Math.max(bx1 - bx0, by1 - by0);
    const groundZ = terrain.minZ;

    const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 1500);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 6;
    controls.maxDistance = span * 2;
    const reset = (top: boolean) => {
      const tilt = top ? Math.PI / 2 : TILT;
      const height = Math.max(1, wrap.clientHeight);
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const { x, y, zoom } = startView(terrain, wrap.clientWidth, height, {
        tilt,
        fov,
      });
      const dist = height / 2 / Math.tan(fov / 2) / zoom;
      controls.target.set(x, groundZ, y);
      camera.position.set(
        x,
        groundZ + dist * Math.sin(tilt),
        y + Math.max(0.01, dist * Math.cos(tilt)),
      );
      controls.update();
    };
    reset(false);
    resetRef.current = reset;

    // Floor
    if (scenery) {
      // Shared between views, so detach it on cleanup but don't dispose it.
      scene.add(scenery);
      // Cut off the ceiling (Archeia Harmonias, Clockwork Castletown).
      renderer.localClippingEnabled = true;
      const cut = hideRoof
        ? [
            new THREE.Plane(
              new THREE.Vector3(0, -1, 0),
              terrain.maxZ + ROOF_HEADROOM,
            ),
          ]
        : null;
      scenery.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const materials = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        materials.forEach((m) => {
          /* eslint-disable no-param-reassign */
          m.clippingPlanes = cut;
          // Only draw walls from the inside, so the near one doesn't block the
          // view.
          m.side = cut ? THREE.FrontSide : THREE.DoubleSide;
          m.needsUpdate = true;
          /* eslint-enable no-param-reassign */
        });
      });
    } else {
      const size = terrain.cell * terrain.w;
      const sizeY = terrain.cell * terrain.h;
      const nx = Math.round(size);
      const ny = Math.round(sizeY);
      const x0 = terrain.minX - terrain.cell / 2;
      const y0 = terrain.minY - terrain.cell / 2;
      const positions = new Float32Array((nx + 1) * (ny + 1) * 3);
      const uvs = new Float32Array((nx + 1) * (ny + 1) * 2);
      const colors = new Float32Array((nx + 1) * (ny + 1) * 3);
      const zRange = Math.max(1, terrain.maxZ - terrain.minZ);
      for (let j = 0; j <= ny; j++) {
        for (let i = 0; i <= nx; i++) {
          const k = j * (nx + 1) + i;
          const wx = x0 + i;
          const wy = y0 + j;
          const z = heightAt(terrain, wx, wy);
          positions[k * 3] = wx;
          positions[k * 3 + 1] = z;
          positions[k * 3 + 2] = wy;
          if (arena) {
            uvs[k * 2] =
              ((wx - arena.originX) * arena.scale) / arena.canvas.width;
            uvs[k * 2 + 1] =
              1 - ((wy - arena.originY) * arena.scale) / arena.canvas.height;
          }
          // Lighter = higher.
          const shade = 0.85 + 0.9 * ((z - terrain.minZ) / zRange);
          colors[k * 3] = shade;
          colors[k * 3 + 1] = shade;
          colors[k * 3 + 2] = shade;
        }
      }
      const index: number[] = [];
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const a = j * (nx + 1) + i;
          const b = a + 1;
          const c = a + nx + 1;
          const d = c + 1;
          index.push(a, c, b, b, c, d);
        }
      }
      const floorGeo = own(new THREE.BufferGeometry());
      floorGeo.setAttribute(
        'position',
        new THREE.BufferAttribute(positions, 3),
      );
      floorGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      floorGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      floorGeo.setIndex(index);
      floorGeo.computeVertexNormals();
      const floorMat = own(
        new THREE.MeshStandardMaterial({
          color: arena ? 0xffffff : 0x3a404e,
          vertexColors: true,
          roughness: 0.92,
          metalness: 0,
          side: THREE.DoubleSide,
        }),
      );
      if (arena) {
        const tex = own(new THREE.CanvasTexture(arena.canvas));
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        floorMat.map = tex;
        floorMat.alphaTest = 0.5;
        // The map is too dark for lighting to show.
        floorMat.color.setScalar(2.2);
      }
      scene.add(new THREE.Mesh(floorGeo, floorMat));

      const baseGeo = own(new THREE.PlaneGeometry(span * 6, span * 6));
      const baseMat = own(new THREE.MeshBasicMaterial({ color: 0x07080a }));
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.rotation.x = -Math.PI / 2;
      base.position.set(centerX, groundZ - 6, centerY);
      scene.add(base);
      const grid = new THREE.GridHelper(span * 3, 60, 0x1c2030, 0x151823);
      grid.position.set(centerX, groundZ - 5.9, centerY);
      scene.add(grid);
      disposables.push(grid.geometry, grid.material as THREE.Material);
    }

    // Crystal
    const crystalGeo = own(new THREE.OctahedronGeometry(1.7));
    const crystalMat = own(
      new THREE.MeshStandardMaterial({
        color: CRYSTAL,
        emissive: CRYSTAL,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      }),
    );
    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    crystal.scale.set(1, 1.5, 1);
    const crystalRingGeo = own(new THREE.RingGeometry(4.8, 5.1, 48));
    const crystalRingMat = own(
      new THREE.MeshBasicMaterial({
        color: CRYSTAL,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      }),
    );
    const crystalRing = new THREE.Mesh(crystalRingGeo, crystalRingMat);
    crystalRing.rotation.x = -Math.PI / 2;
    const crystalLight = new THREE.PointLight(CRYSTAL, 60, 40);
    const crystalGroup = new THREE.Group();
    crystalGroup.add(crystal, crystalRing, crystalLight);
    crystalGroup.visible = false;
    scene.add(crystalGroup);

    // Models of the crystal and the creatures. Their geometry and materials are
    // shared between views, so they aren't disposed.
    const { fov } = camera;
    const added = new Map<THREE.Group, THREE.Object3D>();
    /** Top of the model in yalms, or undefined if it isn't here. */
    const showThing = (group: THREE.Group, name: string, h: number) => {
      const thing = propsRef.current.things?.get(name.toLowerCase());
      if (!thing) return undefined;
      let object = added.get(group);
      if (!object) {
        object = thing.object.clone();
        added.set(group, object);
        group.add(object);
      }
      const far = camera.position.distanceTo(group.position);
      const zoom =
        wrap.clientHeight /
        2 /
        Math.tan(THREE.MathUtils.degToRad(fov / 2)) /
        far;
      const scale = thingScale(thing, zoom);
      object.visible = true;
      object.rotation.y = h;
      object.scale.setScalar(scale);
      return thing.top * scale;
    };
    /** Yalms between a model and its label. */
    const LABEL_GAP = 0.6;

    // Medicine kits and arena events
    type Mark = {
      group: THREE.Group;
      mat: THREE.MeshStandardMaterial;
      label?: {
        canvas: HTMLCanvasElement;
        tex: THREE.CanvasTexture;
        key: string;
        sprite: THREE.Sprite;
      };
    };
    /** Label height for a radius of 1.3y. */
    const NPC_LABEL_Y = 3.6;
    const markGeo = own(new THREE.SphereGeometry(1, 18, 12));
    const discGeo = own(new THREE.CircleGeometry(1, 40));
    const castRingGeo = own(new THREE.RingGeometry(0.85, 1, 48));
    const squareGeo = own(new THREE.PlaneGeometry(2, 2));
    const makeMark = (
      color: number,
      shape: 'ball' | 'disc' | 'ring' | 'pillar' | 'square',
      size: number,
      labelled: boolean,
      labelSize = 1,
    ): Mark => {
      const flat = shape === 'disc' || shape === 'ring' || shape === 'square';
      const mat = own(
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.55,
          roughness: 0.5,
          transparent: true,
          opacity: shape === 'disc' || shape === 'square' ? 0.3 : 1,
          side: flat ? THREE.DoubleSide : THREE.FrontSide,
          depthWrite: !flat,
        }),
      );
      let geo: THREE.BufferGeometry = markGeo;
      if (shape === 'disc') geo = discGeo;
      if (shape === 'ring') geo = castRingGeo;
      if (shape === 'square') geo = squareGeo;
      const mesh = new THREE.Mesh(geo, mat);
      if (flat) {
        mesh.rotation.x = -Math.PI / 2;
        mesh.scale.setScalar(size);
        mesh.position.y = 0.2;
      } else if (shape === 'pillar') {
        // Tornado
        mesh.scale.set(size, size * 3, size);
        mesh.position.y = size * 3;
      } else {
        mesh.scale.setScalar(size);
        mesh.position.y = size + 0.4;
      }
      const group = new THREE.Group();
      group.add(mesh);
      group.visible = false;
      const mark: Mark = { group, mat };
      if (labelled) {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 64;
        const tex = own(new THREE.CanvasTexture(c));
        tex.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(
          own(
            new THREE.SpriteMaterial({
              map: tex,
              sizeAttenuation: false,
              transparent: true,
              depthTest: false,
            }),
          ),
        );
        sprite.center.set(0.5, 0);
        sprite.scale.set(0.11 * labelSize, 0.0275 * labelSize, 1);
        sprite.position.y = flat
          ? 1.2
          : size * (shape === 'pillar' ? 6 : 2) + 1;
        sprite.renderOrder = 11;
        group.add(sprite);
        mark.label = { canvas: c, tex, key: '\u0000', sprite };
      }
      scene.add(group);
      return mark;
    };
    /** `icon` goes behind the text. */
    const setLabel = (
      mark: Mark,
      text: string,
      icon?: HTMLImageElement,
      dim = false,
      color = '#ffffff',
    ) => {
      const l = mark.label;
      const key = `${text}|${icon ? 1 : 0}|${dim ? 1 : 0}`;
      if (!l || l.key === key) return;
      l.key = key;
      const ctx = l.canvas.getContext('2d')!;
      ctx.clearRect(0, 0, l.canvas.width, l.canvas.height);
      if (icon) {
        const d = l.canvas.height;
        ctx.globalAlpha = dim ? 0.4 : 1;
        ctx.drawImage(icon, (l.canvas.width - d) / 2, 0, d, d);
        ctx.globalAlpha = 1;
      }
      if (text) {
        ctx.font = 'bold 34px "Segoe UI", Tahoma, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 6;
        ctx.strokeStyle = '#000000';
        ctx.strokeText(text, l.canvas.width / 2, l.canvas.height / 2);
        ctx.fillStyle = color;
        ctx.fillText(text, l.canvas.width / 2, l.canvas.height / 2);
      }
      l.tex.needsUpdate = true;
    };
    const place = (mark: Mark, x: number, y: number) => {
      mark.group.position.set(x, heightAt(terrain, x, y), y);
    };

    const kitMarks = (model.kits ?? []).map((kit) => {
      const mark = makeMark(0x46a03f, 'ball', 0.9, true, 1.6);
      place(mark, kit.x, kit.y);
      return { kit, mark };
    });
    const MARK_STYLE: Record<
      string,
      [number, 'ball' | 'disc' | 'ring' | 'pillar' | 'square', number, boolean]
    > = {
      Bomb: [0xc02020, 'ball', 1.2, true],
      BombOrb: [0xffa030, 'ball', 0.5, false],
      Feather: [0x303030, 'ball', 1.0, true],
      Tornado: [0xc0c0c0, 'pillar', 1.2, false],
      SwiftOrb: [0x50d050, 'ball', 0.5, false],
      Gold: [0xf0d830, 'ball', 0.5, true],
      Cast: [0xe0453c, 'ring', 5, true],
      TrickFloor: [0xe8e0c8, 'square', TRICK_FLOOR_HALF, false],
      Flip: [0xe02020, 'square', TRICK_FLOOR_HALF, false],
    };
    const NPC_TEXT: Record<string, string> = {
      Yojimbo: 'Yojimbo',
      Onmyoji: 'Onmyoji',
    };
    // Bomb: landing circle, then a cross through the arena.
    const lineGeo = own(new THREE.PlaneGeometry(1, 1));
    const makeBlast = (x: number, y: number) => {
      const mat = own(
        new THREE.MeshBasicMaterial({
          color: 0xffa030,
          transparent: true,
          opacity: 0.25,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const h = heightAt(terrain, x, y) + 0.25;
      const eastWest = new THREE.Mesh(lineGeo, mat);
      eastWest.rotation.x = -Math.PI / 2;
      eastWest.scale.set(800, BOMB_LINE_HALF_WIDTH * 2, 1);
      eastWest.position.set(x, h, y);
      const northSouth = new THREE.Mesh(lineGeo, mat);
      northSouth.rotation.x = -Math.PI / 2;
      northSouth.scale.set(BOMB_LINE_HALF_WIDTH * 2, 800, 1);
      northSouth.position.set(x, h + 0.02, y);
      const lines = new THREE.Group();
      lines.add(eastWest, northSouth);
      const circleMat = own(mat.clone());
      const circle = new THREE.Mesh(discGeo, circleMat);
      circle.rotation.x = -Math.PI / 2;
      circle.scale.setScalar(BOMB_IMPACT_RADIUS);
      circle.position.set(x, h + 0.04, y);
      lines.visible = false;
      circle.visible = false;
      scene.add(lines, circle);
      return { lines, mat, circle, circleMat };
    };
    const arenaMarks = (model.markers ?? []).flatMap((m) => {
      if (m.kind === 'GeyserCircle') return [];
      const [color, shape, size, labelled] = MARK_STYLE[m.kind] ?? [
        0x804080,
        'ball',
        1.3,
        true,
      ];
      const mark = makeMark(color, shape, size, labelled);
      place(mark, m.x, m.y);
      // Stack the labels: caster, cast, then the antlion's second cast.
      if (m.kind === 'Cast' && m.by && mark.label) {
        mark.label.sprite.position.y = NPC_LABEL_Y;
        mark.label.sprite.center.y = m.label === 'Devour' ? -2 : -1;
      }
      return [
        { m, mark, blast: m.kind === 'Bomb' ? makeBlast(m.x, m.y) : null },
      ];
    });
    /** Flat ring that follows the ground. */
    const drape = (x: number, y: number, inner: number, outer: number) => {
      const geo = own(
        new THREE.RingGeometry(
          inner,
          outer,
          64,
          Math.max(1, Math.round((outer - inner) / 2)),
        ),
      );
      geo.rotateX(-Math.PI / 2);
      const p = geo.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        p.setXYZ(
          i,
          p.getX(i) + x,
          heightAt(terrain, p.getX(i) + x, p.getZ(i) + y) + 0.3,
          p.getZ(i) + y,
        );
      }
      return geo;
    };
    const flatMat = (color: number, opacity: number) =>
      own(
        new THREE.MeshBasicMaterial({
          color,
          opacity,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
    // Area of effect of casts.
    const ranges = (model.markers ?? [])
      .filter((m) => m.kind === 'Cast' && m.radius)
      .map((m) => {
        const color = m.by === 'Acutender' ? 0x50d050 : 0xe0453c;
        const r = m.radius!;
        const group = new THREE.Group();
        group.add(
          new THREE.Mesh(drape(m.x, m.y, 0, r - 0.35), flatMat(color, 0.18)),
          new THREE.Mesh(drape(m.x, m.y, r - 0.35, r), flatMat(color, 0.8)),
        );
        group.visible = false;
        scene.add(group);
        return { m, group };
      });
    // Limit break, Seraph and turret circles.
    const limitMarks = model.limitCircles.map((c) => {
      const color = new THREE.Color(c.color).getHex();
      const mark = makeMark(color, 'ring', 0.5, true, 1.4);
      place(mark, c.x, c.y);
      const group = new THREE.Group();
      const fill = new THREE.Mesh(
        drape(c.x, c.y, 0, c.radius - 0.25),
        flatMat(color, 0.28),
      );
      group.add(fill);
      const edge = (
        inner: number,
        outer: number,
        tint: number,
        order: number,
      ) => {
        const mat = flatMat(tint, 0.95);
        const ring = new THREE.Mesh(drape(c.x, c.y, inner, outer), mat);
        ring.renderOrder = order;
        group.add(ring);
        return mat;
      };
      // Drawn over the models, which would hide it.
      if (limitModel(c) === 'mesotesfx') {
        // Both teams' Mesotes are blue, so the edge has to tell them apart.
        edge(c.radius - 0.2, c.radius + 0.6, 0x000000, 8).depthTest = false;
        edge(c.radius - 0.05, c.radius + 0.45, color, 9).depthTest = false;
      } else if (FILLS_CIRCLE.includes(limitModel(c)))
        edge(c.radius - 0.25, c.radius, color, 9).depthTest = false;
      else edge(c.radius - 0.25, c.radius, color, 0);
      group.visible = false;
      scene.add(group);
      const thing = new THREE.Group();
      const ground = FILLS_CIRCLE.includes(limitModel(c))
        ? topAt(terrain, c.x, c.y, c.radius)
        : heightAt(terrain, c.x, c.y);
      thing.position.set(c.x, ground, c.y);
      group.add(thing);
      return { c, mark, group, fill, thing };
    });
    const limitUseMarks = new Map(
      model.limitUses.map((use) => {
        const color = new THREE.Color(use.color).getHex();
        const mark = makeMark(color, 'ring', 0.5, true, 1.4);
        mark.mat.visible = false;
        const radius = use.range?.radius ?? 1;
        const [fill, edge] = [flatMat(color, 0.28), flatMat(color, 0.95)];
        const range = new THREE.Group();
        const disc = new THREE.Mesh(discGeo, fill);
        disc.scale.setScalar(radius);
        const ring = new THREE.Mesh(
          own(new THREE.RingGeometry(radius - 0.25, radius, 96)),
          edge,
        );
        range.rotation.x = -Math.PI / 2;
        range.position.y = 0.3;
        // It moves, so it can't follow the ground like the others.
        [fill, edge].forEach((mat) => {
          mat.depthTest = false;
        });
        ring.renderOrder = 9;
        range.add(disc, ring);
        mark.group.add(range);
        return [use, { mark, range, disc }] as const;
      }),
    );
    /** Copies of the animations, by use. */
    const playing = new Map<THREE.Group, THREE.Object3D>();
    const creatureMarks = (model.creatures ?? []).map((c) => {
      const mark = makeMark(0x804080, 'ball', 1.3, true);
      place(mark, c.x, c.y);
      return { c, mark };
    });
    // Geysers in the middle of the sandpits, and their healing circles.
    const geysers = new THREE.Group();
    const geyserColumns: THREE.Group[] = [];
    if (model.heatWaves?.length) {
      const [fill, edge] = [flatMat(0xe0453c, 0.5), flatMat(0xe0453c, 1)];
      SANDPITS.forEach(([gx, gy]) => {
        const column = new THREE.Group();
        column.position.set(gx, heightAt(terrain, gx, gy), gy);
        geyserColumns.push(column);
        geysers.add(
          column,
          new THREE.Mesh(drape(gx, gy, 0, GEYSER_RADIUS), fill),
          new THREE.Mesh(
            drape(gx, gy, GEYSER_RADIUS - 0.2, GEYSER_RADIUS),
            edge,
          ),
        );
      });
    }
    geysers.visible = false;
    scene.add(geysers);
    const circleEdgeGeo = own(new THREE.RingGeometry(0.9, 1, 40));
    const circleFill = flatMat(0x40c0ff, 0.4);
    const circleEdge = flatMat(0x40c0ff, 1);
    const circleFlash = flatMat(0xa0e0ff, 0.8);
    const circles = (model.markers ?? [])
      .filter((m) => m.kind === 'GeyserCircle')
      .map((m) => {
        const group = new THREE.Group();
        const fill = new THREE.Mesh(discGeo, circleFill);
        const edge = new THREE.Mesh(circleEdgeGeo, circleEdge);
        edge.scale.setScalar(GEYSER_RADIUS);
        edge.position.z = 0.02;
        group.add(fill, edge);
        group.rotation.x = -Math.PI / 2;
        group.position.set(m.x, heightAt(terrain, m.x, m.y) + 0.35, m.y);
        group.visible = false;
        scene.add(group);
        return { m, group, fill };
      });

    // Players
    const bodyGeo = own(new THREE.CapsuleGeometry(0.5, 0.9, 4, 12));
    const noseGeo = own(new THREE.ConeGeometry(0.3, 0.8, 10));
    const ringGeo = own(new THREE.RingGeometry(1.0, 1.25, 32));
    const guardGeo = own(new THREE.SphereGeometry(1.45, 20, 14));
    const ringMat = own(
      new THREE.MeshBasicMaterial({ color: SELECT, side: THREE.DoubleSide }),
    );
    const guardMat = own(
      new THREE.MeshBasicMaterial({
        color: 0xbfe6ff,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    const pawns: Pawn[] = model.players.map((index) => {
      const info = model.actors[index];
      const color = new THREE.Color(info.color);
      const bodyMat = own(
        new THREE.MeshStandardMaterial({ color, roughness: 0.55 }),
      );
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 0.95;
      body.userData.actor = index;
      const nose = new THREE.Mesh(noseGeo, bodyMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 1.15, 0.75);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.12;
      const guard = new THREE.Mesh(guardGeo, guardMat);
      guard.position.y = 0.95;

      const labelCanvas = document.createElement('canvas');
      labelCanvas.width = LABEL_W;
      labelCanvas.height = LABEL_H;
      const labelTex = own(new THREE.CanvasTexture(labelCanvas));
      labelTex.colorSpace = THREE.SRGBColorSpace;
      const labelMat = own(
        new THREE.SpriteMaterial({
          map: labelTex,
          depthTest: false,
          sizeAttenuation: false,
          transparent: true,
        }),
      );
      const label = new THREE.Sprite(labelMat);
      label.center.set(0.5, 0);
      label.scale.set(LABEL_SIZE, (LABEL_SIZE * LABEL_H) / LABEL_W, 1);
      label.position.y = 2.5;
      label.renderOrder = 10;

      const iconsCanvas = document.createElement('canvas');
      iconsCanvas.width = ICONS_W;
      iconsCanvas.height = ICONS_H;
      const iconsTex = own(new THREE.CanvasTexture(iconsCanvas));
      iconsTex.colorSpace = THREE.SRGBColorSpace;
      const icons = new THREE.Sprite(
        own(
          new THREE.SpriteMaterial({
            map: iconsTex,
            depthTest: false,
            sizeAttenuation: false,
            transparent: true,
          }),
        ),
      );
      icons.scale.set((ICON_SIZE * ICONS_W) / ICONS_H, ICON_SIZE, 1);
      // Above the HP bar, from its left edge, at any distance.
      icons.center.set(
        (0.34 * LABEL_SIZE) / icons.scale.x,
        (-LABEL_SIZE * (LABEL_H - BARS_Y)) / LABEL_W / ICON_SIZE,
      );
      icons.position.copy(label.position);
      icons.renderOrder = 11;
      icons.visible = false;

      const group = new THREE.Group();
      group.scale.setScalar(PAWN_SCALE);
      group.add(body, nose, ring, guard, label, icons);
      group.visible = false;
      scene.add(group);

      const trailGeo = own(new THREE.BufferGeometry());
      trailGeo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3),
      );
      const trailMat = own(
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 }),
      );
      const trail = new THREE.Line(trailGeo, trailMat);
      trail.frustumCulled = false;
      trail.visible = false;
      scene.add(trail);

      return {
        index,
        group,
        body,
        bodyMat,
        nose,
        ring,
        guard,
        label,
        icons,
        iconsCanvas,
        iconsTex,
        iconsKey: '',
        labelCanvas,
        labelTex,
        labelKey: '',
        trail,
        color,
      };
    });

    // Action and target lines
    const segGeo = own(new THREE.BufferGeometry());
    const segPos = new Float32Array(MAX_SEGMENTS * 6);
    const segCol = new Float32Array(MAX_SEGMENTS * 6);
    segGeo.setAttribute('position', new THREE.BufferAttribute(segPos, 3));
    segGeo.setAttribute('color', new THREE.BufferAttribute(segCol, 3));
    const segMat = own(
      new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }),
    );
    const segments = new THREE.LineSegments(segGeo, segMat);
    segments.frustumCulled = false;
    segments.renderOrder = 5;
    scene.add(segments);

    const drawIcons = (p: Pawn, icons: PlayerIcon[], signs: number[]) => {
      p.icons.visible = icons.length + signs.length > 0;
      const key = [...signs, ...icons.map((i) => `${i.icon}:${i.left}`)].join(
        '|',
      );
      if (!p.icons.visible || key === p.iconsKey) return;
      p.iconsKey = key;
      p.iconsTex.needsUpdate = true;
      const ctx = p.iconsCanvas.getContext('2d')!;
      ctx.clearRect(0, 0, ICONS_W, ICONS_H);
      const tall = ICONS_H - 8;
      drawIconRow(ctx, icons, 0, ICONS_H - 4, tall, signs);
    };

    const drawLabel = (
      p: Pawn,
      s: ActorState,
      cast: { name: string; k: number } | undefined,
      highlight: boolean,
      showName: boolean,
    ) => {
      const info = model.actors[p.index];
      const hp = s.maxHp ? Math.min(1, s.hp / s.maxHp) : 0;
      const gauge = limitGaugeAt(
        model,
        p.index,
        propsRef.current.timeRef.current,
      );
      const icon = jobIconImage(info.job, () => {
        // eslint-disable-next-line no-param-reassign
        p.labelKey = '';
      });
      const { timeRef, options } = propsRef.current;
      const use =
        s.dead || !(options.uses ?? true)
          ? undefined
          : lastUseImage(model, p.index, timeRef.current);
      const key = [
        use?.src ?? '',
        Math.round(hp * 50),
        Math.round(s.mp / 500),
        s.shield,
        gauge === undefined ? '' : Math.round(gauge * 100),
        s.dead,
        s.left,
        cast?.name ?? '',
        cast ? Math.round(cast.k * 20) : 0,
        highlight,
        showName,
        Boolean(icon),
      ].join('|');
      if (key === p.labelKey) return;
      // eslint-disable-next-line no-param-reassign
      p.labelKey = key;
      const ctx = p.labelCanvas.getContext('2d')!;
      ctx.clearRect(0, 0, LABEL_W, LABEL_H);
      ctx.globalAlpha = s.dead ? 0.55 : 1;
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      if (cast) {
        ctx.font = '17px "Segoe UI", Tahoma, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
        ctx.strokeText(cast.name, LABEL_W / 2, 12);
        ctx.fillStyle = '#ffd9a0';
        ctx.fillText(cast.name, LABEL_W / 2, 12);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.fillRect(48, 24, 160, 7);
        ctx.fillStyle = '#ffb347';
        ctx.fillRect(49, 25, 158 * Math.min(1, cast.k), 5);
      }

      const text = showName ? shortName(info.name) : '';
      ctx.font = 'bold 11px "Segoe UI", Tahoma, sans-serif';
      const tw = ctx.measureText(text).width;
      const iw = 30;
      const total = iw + (text ? 6 + tw : 0);
      let x = (LABEL_W - total) / 2;
      const cy = NAME_Y;
      ctx.beginPath();
      ctx.arc(x + iw / 2, cy, iw / 2, 0, Math.PI * 2);
      ctx.fillStyle = s.dead ? '#3a3a3a' : info.color;
      ctx.fill();
      if (icon) {
        ctx.drawImage(icon, x - 2, cy - iw / 2 - 2, iw + 4, iw + 4);
      } else {
        ctx.font = 'bold 12px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(info.job ?? '?', x + iw / 2, cy + 1);
        ctx.font = 'bold 11px "Segoe UI", Tahoma, sans-serif';
      }
      x += iw + 6;
      if (text) {
        ctx.textAlign = 'left';
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
        ctx.strokeText(text, x, cy + 1);
        ctx.fillStyle = highlight ? SELECT : '#ffffff';
        ctx.fillText(text, x, cy + 1);
      }

      if (s.dead) {
        ctx.font = `bold ${s.left ? 11 : 18}px "Segoe UI", Tahoma, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        const word = s.left ? 'Left' : 'KO';
        ctx.strokeText(word, LABEL_W / 2, BARS_Y + 12);
        ctx.fillStyle = s.left ? '#ffffff' : '#ff5a4d';
        ctx.fillText(word, LABEL_W / 2, BARS_Y + 12);
        // Limit gauge is kept on death.
        if (gauge !== undefined && !s.left) {
          const bw = 170;
          const bx = (LABEL_W - bw) / 2;
          ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
          ctx.fillRect(bx - 2, BARS_Y + 22, bw + 4, 8);
          ctx.fillStyle = limitGaugeColor(gauge);
          ctx.fillRect(bx, BARS_Y + 24, bw * gauge, 4);
        }
      } else {
        const bw = 170;
        const bx = (LABEL_W - bw) / 2;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
        ctx.fillRect(bx - 2, BARS_Y, bw + 4, gauge === undefined ? 22 : 28);
        ctx.fillStyle = info.barColor;
        ctx.fillRect(bx, BARS_Y + 2, bw * hp, 12);
        if (s.shield > 0) {
          ctx.fillStyle = SHIELD;
          ctx.fillRect(bx, BARS_Y + 2, bw * Math.min(1, s.shield / 100), 5);
        }
        ctx.fillStyle = MP;
        ctx.fillRect(bx, BARS_Y + 16, bw * Math.min(1, s.mp / 10000), 4);
        if (gauge !== undefined) {
          ctx.fillStyle = limitGaugeColor(gauge);
          ctx.fillRect(bx, BARS_Y + 22, bw * gauge, 4);
        }
        if (use) {
          const side = 48 * USE_SCALE;
          ctx.drawImage(use, bx + bw + 5, BARS_Y, side, side);
        }
      }
      ctx.globalAlpha = 1;
      // eslint-disable-next-line no-param-reassign
      p.labelTex.needsUpdate = true;
    };

    // Frame loop
    const states: ActorState[] = [];
    const tmp = { x: 0, y: 0, z: 0, h: 0 };
    const followAt = new THREE.Vector3();
    const followDelta = new THREE.Vector3();
    const damage = new THREE.Color(DAMAGE);
    const heal = new THREE.Color(HEAL);
    const select = new THREE.Color(SELECT);
    const grey = new THREE.Color(0x4a4a4a);
    /** Where the labels go, by creature. */
    const tops = new Map<string, number>();
    let raf = 0;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const { timeRef, selected, options } = propsRef.current;
      const W = wrap.clientWidth;
      const H = wrap.clientHeight;
      if (W === 0 || H === 0) return;
      const pr = renderer.getPixelRatio();
      if (
        canvas.width !== Math.round(W * pr) ||
        canvas.height !== Math.round(H * pr)
      ) {
        renderer.setSize(W, H, false);
      }
      // The canvas outlives the camera, so it can already have the right size.
      if (camera.aspect !== W / H) {
        camera.aspect = W / H;
        camera.updateProjectionMatrix();
      }
      const t = timeRef.current;
      while (states.length < model.actors.length) states.push(newActorState());
      model.actors.forEach((a) => sampleActor(a.actor, t, states[a.index]));

      const cs = model.crystal >= 0 ? states[model.crystal] : undefined;
      crystalGroup.visible = Boolean(cs?.seen);
      if (cs?.seen) {
        crystalGroup.position.set(cs.x, cs.z, cs.y);
        const real = showThing(crystalGroup, 'crystal', cs.h) !== undefined;
        crystal.visible = !real;
        crystalLight.visible = !real;
        crystal.position.y = 3.2 + Math.sin(t / 600) * 0.35;
        crystal.rotation.y = t / 900;
        crystalRing.position.y = 0.15;
        crystalLight.position.y = 3.2;
      }

      let seg = 0;
      const addSegment = (
        a: ActorState,
        b: ActorState,
        color: THREE.Color,
        strength: number,
      ) => {
        if (seg >= MAX_SEGMENTS) return;
        const o = seg * 6;
        segPos[o] = a.x;
        segPos[o + 1] = a.z + 1.6;
        segPos[o + 2] = a.y;
        segPos[o + 3] = b.x;
        segPos[o + 4] = b.z + 1.6;
        segPos[o + 5] = b.y;
        for (let i = 0; i < 2; i++) {
          segCol[o + i * 3] = color.r * strength;
          segCol[o + i * 3 + 1] = color.g * strength;
          segCol[o + i * 3 + 2] = color.b * strength;
        }
        seg++;
      };

      pawns.forEach((p) => {
        const s = states[p.index];
        const mine = p.index === selected;
        const info = model.actors[p.index];
        p.group.visible = s.seen;
        if (!s.seen) {
          p.trail.visible = false;
          return;
        }
        p.group.position.set(s.x, s.z, s.y);
        p.body.rotation.set(0, 0, 0);
        p.group.rotation.y = s.h;
        if (s.dead) {
          p.body.rotation.x = s.left ? 0 : Math.PI / 2;
          p.body.position.y = s.left ? 0.95 : 0.5;
          p.bodyMat.color.copy(grey);
        } else {
          p.body.position.y = 0.95;
          p.bodyMat.color.copy(p.color);
        }
        p.nose.visible = !s.dead;
        p.ring.visible = mine || info.isLocal;
        p.ring.scale.setScalar(mine ? 1.25 : 1);
        p.guard.visible =
          !s.dead &&
          spansAt(model.statuses[p.index], t).some((st) => isGuard(st.name));
        drawIcons(
          p,
          s.dead
            ? []
            : playerIconsAt(model, p.index, t, {
                statuses: options.statuses ?? true,
                arena: options.arena ?? true,
                amps: options.amps,
              }).filter(({ icon }) => gameIcon(icon)),
          s.dead || !(options.signs ?? true)
            ? []
            : signIconsAt(model, p.index, t).filter((id) => gameIcon(id)),
        );
        const cast = s.dead ? undefined : spansAt(model.casts[p.index], t)[0];
        drawLabel(
          p,
          s,
          cast && {
            name: cast.name,
            k: (t - cast.from) / Math.max(1, cast.to - cast.from),
          },
          mine || info.isLocal,
          options.names || mine,
        );

        p.trail.visible = options.trails && !s.dead;
        if (p.trail.visible) {
          const attr = p.trail.geometry.getAttribute(
            'position',
          ) as THREE.BufferAttribute;
          let lastX = s.x;
          let lastY = s.y;
          let lastZ = s.z;
          // Newest first, so respawns just collapse the older points.
          for (let i = 0; i < TRAIL_POINTS; i++) {
            const back = (i * TRAIL_MS) / (TRAIL_POINTS - 1);
            if (
              samplePosition(info.actor, t - back, tmp) &&
              Math.hypot(tmp.x - lastX, tmp.y - lastY) < 12
            ) {
              lastX = tmp.x;
              lastY = tmp.y;
              lastZ = tmp.z;
            }
            attr.setXYZ(i, lastX, lastZ + 0.25, lastY);
          }
          attr.needsUpdate = true;
        }

        const g = s.target >= 0 ? states[s.target] : undefined;
        if (!s.dead && g?.seen && s.target !== p.index) {
          if (mine) addSegment(s, g, select, 1);
          else if (options.targets) addSegment(s, g, p.color, 0.55);
        }
      });

      if (options.effects) {
        const acts = model.actions;
        for (let i = firstEventAt(acts, t - EFFECT_MS); i < acts.length; i++) {
          const a = acts[i];
          if (a.t > t) break;
          const src = a.s >= 0 ? states[a.s] : undefined;
          if (!src?.seen) continue;
          const fade = 1 - (t - a.t) / EFFECT_MS;
          a.g.forEach(([gi, , kind]) => {
            const g = states[gi];
            if (kind && g?.seen && gi !== a.s) {
              addSegment(src, g, kind === 1 ? damage : heal, fade);
            }
          });
        }
      }
      segGeo.setDrawRange(0, seg * 2);
      // Medicine kits
      const showKits =
        (options.kits ?? true) && t >= model.start + KIT_SPAWN_MS;
      kitMarks.forEach(({ kit, mark }) => {
        mark.group.visible = showKits;
        if (!showKits) return;
        const left = kitCooldown(kit, t);
        mark.mat.color.setHex(left > 0 ? 0x505050 : 0x46a03f);
        mark.mat.emissive.setHex(left > 0 ? 0x202020 : 0x46a03f);
        mark.mat.opacity = left > 0 ? 0.45 : 1;
        const icon = kitIconImage();
        setLabel(
          mark,
          left > 0 ? String(Math.ceil(left)) : icon ? '' : 'Kit',
          icon,
          left > 0,
        );
      });

      // Arena events
      const showArena = options.arena ?? true;
      geysers.visible = showArena && heatWaveAt(model, t) !== undefined;
      if (geysers.visible)
        geyserColumns.forEach((c) => showThing(c, 'geyser', 0));
      circles.forEach(({ m, group, fill }) => {
        // Fills up, then flashes on heal.
        const heals = m.end + GEYSER_HEAL_MS;
        group.visible =
          showArena && t >= m.start && t <= heals + GEYSER_FLASH_MS;
        if (!group.visible) return;
        const k = Math.min(1, (t - m.start) / Math.max(1, heals - m.start));
        fill.scale.setScalar(Math.max(0.01, GEYSER_RADIUS * k));
        fill.material = k < 1 ? circleFill : circleFlash;
      });
      const showNpc = (mark: Mark, kind: string, h: number) => {
        const top = showThing(mark.group, kind, h);
        mark.mat.visible = top === undefined;
        if (top === undefined) return;
        mark.label!.sprite.position.y = top + LABEL_GAP;
        tops.set(kind, top + LABEL_GAP);
      };
      /** Uses the model instead of the shape if it's here. */
      const showModel = (mark: Mark, kind: string, h = 0) => {
        const top = showThing(mark.group, kind, h);
        mark.mat.visible = top === undefined;
        if (top !== undefined && mark.label)
          mark.label.sprite.position.y = top + LABEL_GAP;
      };
      creatureMarks.forEach(({ c, mark }) => {
        mark.group.visible = showArena && t >= c.start && t <= c.end;
        if (!mark.group.visible) return;
        setLabel(mark, c.kind);
        showNpc(mark, c.kind, 0);
      });
      const playEffect = (
        group: THREE.Group,
        name: string,
        ms: number,
        turn: number,
      ) => {
        const thing = propsRef.current.things?.get(name);
        if (!thing?.effect) return false;
        let object = playing.get(group);
        if (!object) {
          object = thing.object.clone();
          prepareEffect(object);
          playing.set(group, object);
          group.add(object);
        }
        object.rotation.y = turn;
        poseEffect(object, ms / 1000, camera, false);
        return true;
      };
      limitMarks.forEach(({ c, mark, group, fill, thing }) => {
        const on = circleShown(c, options) && t >= c.start && t < c.end;
        group.visible = on;
        mark.group.visible = on;
        if (on) {
          setLabel(mark, `${c.name} ${Math.ceil((c.end - t) / 1000)}s`);
          const name = limitModel(c);
          const drawn =
            playEffect(thing, name, t - c.start, 0) ||
            showThing(thing, name, 0) !== undefined;
          fill.visible = !drawn || !FILLS_CIRCLE.includes(name);
        }
      });
      limitUseMarks.forEach(({ mark }) => {
        mark.group.visible = false;
      });
      limitUsesAt(model, t, options).forEach((shown) => {
        const { use, x, y, z, turn, range } = shown;
        const { mark, range: circle, disc } = limitUseMarks.get(use)!;
        mark.group.visible = true;
        mark.group.position.set(x, z, y);
        mark.label!.sprite.visible = Boolean(range);
        setLabel(mark, use.name);
        const drawn = playEffect(mark.group, use.model, t - use.start, turn);
        circle.visible = Boolean(range);
        disc.visible = !drawn;
      });
      ranges.forEach(({ m, group }) => {
        group.visible = showArena && t >= m.start && t <= m.end;
      });
      arenaMarks.forEach(({ m, mark, blast }) => {
        if (blast) {
          const fuse = m.start + BOMB_FUSE_MS - t;
          const impact = m.start + BOMB_IMPACT_MS - t;
          const on = showArena && t >= m.start;
          // Faint at first, stronger once the game shows the telegraph.
          blast.lines.visible = on && fuse > -600;
          if (fuse > BOMB_TELEGRAPH_MS) blast.mat.opacity = 0.12;
          else blast.mat.opacity = fuse > 0 ? 0.3 : 0.7;
          blast.circle.visible = on && impact > -400;
          blast.circleMat.opacity = impact > 0 ? 0.3 : 0.65;
        }
        const lead = m.kind === 'Flip' ? PURPLE_MS : 0;
        if (!showArena || t < m.start - lead) {
          mark.group.visible = false;
          return;
        }
        if (m.kind === 'TrickFloor') {
          mark.group.visible = t <= m.end + 300;
          mark.mat.opacity = 0.12;
          return;
        }
        if (m.kind === 'Flip') {
          // Purple before the flip, then red.
          mark.group.visible = t <= m.end + 300;
          mark.mat.color.setHex(t < m.start ? 0xa030e0 : 0xe02020);
          const fade = Math.min(
            1,
            Math.max(0, (m.end - t) / Math.max(1, m.end - m.start)),
          );
          mark.mat.opacity = t < m.start ? 0.7 : 0.15 + 0.75 * fade;
          // Just above the mat.
          mark.group.position.y = heightAt(terrain, m.x, m.y) + 0.05;
          return;
        }
        if (m.kind === 'Cast') {
          mark.group.visible = t <= m.end;
          if (mark.group.visible) {
            setLabel(
              mark,
              `${m.label ?? ''} ${(Math.max(0, m.end - t) / 1000).toFixed(1)}s`.trim(),
            );
            const top = m.by && tops.get(m.by);
            if (top) mark.label!.sprite.position.y = top;
          }
          return;
        }
        if (m.kind === 'Gold') {
          // Once taken, only the name is left.
          mark.mat.visible = t <= m.end;
          mark.group.visible =
            t <= m.end || (Boolean(m.holder) && t < m.end + TAKER_MS);
          if (t <= m.end) showModel(mark, m.kind);
          const model3d = added.get(mark.group);
          if (model3d) model3d.visible = t <= m.end;
          if (t <= m.end || !m.holder) setLabel(mark, '');
          else {
            setLabel(
              mark,
              shortName(m.holder.name),
              undefined,
              false,
              m.holder.color,
            );
          }
          return;
        }
        if (t > m.end + 300) {
          mark.group.visible = false;
          return;
        }
        mark.group.visible = true;
        if (m.path) {
          const [px, py] = markerPosition(m, t);
          // Hide until they start moving.
          if (NPC_TEXT[m.kind] && Math.hypot(px - m.x, py - m.y) < 3) {
            mark.group.visible = false;
            return;
          }
          place(mark, px, py);
        }
        if (!NPC_TEXT[m.kind])
          showModel(mark, m.kind, m.kind === 'Tornado' ? tornadoTurn(t) : 0);
        if (m.kind === 'Bomb') {
          const fuse = m.start + BOMB_FUSE_MS - t;
          mark.group.visible = fuse > 0;
          setLabel(mark, String(Math.ceil(fuse / 1000)));
        } else if (m.kind === 'Feather') {
          const launch = m.start + FEATHER_MS - t;
          // No path in older recordings.
          mark.group.visible = Boolean(m.path);
          if (launch <= 0 && m.holder) {
            setLabel(
              mark,
              shortName(m.holder.name),
              undefined,
              false,
              m.holder.color,
            );
          } else {
            setLabel(
              mark,
              launch > 0 ? `Feather ${Math.ceil(launch / 1000)}` : 'Feather',
            );
          }
        } else if (NPC_TEXT[m.kind]) {
          setLabel(mark, NPC_TEXT[m.kind]);
          showNpc(mark, m.kind, markerHeading(m, t));
        }
      });

      segGeo.getAttribute('position').needsUpdate = true;
      segGeo.getAttribute('color').needsUpdate = true;

      if (options.follow && selected !== null && states[selected]?.seen) {
        const s = states[selected];
        followAt.set(s.x, s.z + 1, s.y);
        followDelta.copy(followAt).sub(controls.target).multiplyScalar(0.15);
        controls.target.add(followDelta);
        camera.position.add(followDelta);
      }
      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);

    // Picking
    const raycaster = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const aim = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          -((e.clientY - r.top) / r.height) * 2 + 1,
        ),
        camera,
      );
    };
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
      setHint(undefined);
    };
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0));
    const hit = new THREE.Vector3();
    const onMove = (e: PointerEvent) => {
      if (e.buttons) return;
      aim(e);
      const { options, timeRef } = propsRef.current;
      const spot = hoverSpots(model, timeRef.current, {
        arena: options.arena ?? true,
        kits: options.kits ?? true,
        lbs: options.lbs,
        abilities: options.abilities,
      })
        .reverse()
        .find((s) => {
          const h = heightAt(terrain, s.x, s.y);
          if (!s.r) {
            const [middle, near] = s.tall ? [3, 3.5] : [1.6, 2];
            return (
              raycaster.ray.distanceToPoint(hit.set(s.x, h + middle, s.y)) <
              near
            );
          }
          ground.constant = -h;
          return (
            raycaster.ray.intersectPlane(ground, hit) !== null &&
            onSpot(s, s.x - hit.x, s.y - hit.z, 0)
          );
        });
      setHint(spot && { x: e.clientX, y: e.clientY, text: spot.text });
    };
    const onLeave = () => setHint(undefined);
    const onUp = (e: PointerEvent) => {
      if (!down || e.button !== 0) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4;
      down = null;
      if (moved) return;
      aim(e);
      // Players are small on screen, so use a generous radius.
      let best: number | null = null;
      let bestDist = 2.2 * PAWN_SCALE;
      pawns.forEach((p) => {
        if (!p.group.visible) return;
        const d = raycaster.ray.distanceToPoint(
          p.group.position.clone().setY(p.group.position.y + 1.4),
        );
        if (d < bestDist) {
          best = p.index;
          bestDist = d;
        }
      });
      propsRef.current.onSelect(best);
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);

    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      controls.dispose();
      if (scenery) scene.remove(scenery);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      resetRef.current = () => {};
    };
  }, [model, arena, terrain, scenery, hideRoof]);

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
          display: 'block',
        }}
      />
      {hint && (
        <Tooltip x={hint.x} y={hint.y}>
          {hint.text}
        </Tooltip>
      )}
      <div
        style={{
          position: 'absolute',
          right: 6,
          top: 6,
          display: 'flex',
          gap: 4,
        }}
      >
        <ImButton
          tip="Look straight down"
          onClick={() => resetRef.current(true)}
        >
          Top
        </ImButton>
        <ImButton
          tip="Back to the default angle"
          onClick={() => resetRef.current(false)}
        >
          Reset view
        </ImButton>
      </div>
    </div>
  );
};

export default Replay3D;
