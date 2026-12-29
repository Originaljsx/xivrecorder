/**
 * 3D replay of a CC match. The floor is the arena's floor plan draped over
 * ground heights learned from the players' own movement, so ramps and
 * platforms show up without any game models. Drag to orbit, right-drag to
 * pan, wheel to zoom, click a player to select them.
 */
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ImButton, Tooltip } from '../imgui';
import {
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
  TRICK_FLOOR_HALF,
  firstEventAt,
  heatWaveAt,
  heightAt,
  hoverSpots,
  isCastingElixirAt,
  isMiniAt,
  kitCooldown,
  limitGaugeAt,
  markerPosition,
  newActorState,
  onSpot,
  sampleActor,
  samplePosition,
  spansAt,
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
  isGuard,
  jobIconImage,
  kitIconImage,
  limitGaugeColor,
  miniIconImage,
  shortName,
} from './replayDraw';

const BG = 0x0d0e12;
const MAX_SEGMENTS = 160;
const TRAIL_POINTS = 21;
/** Pawns are drawn larger than life so they read from across the arena. */
const PAWN_SCALE = 2.2;
const LABEL_W = 256;
const LABEL_H = 104;
/** Label width as a fraction of the view height. */
const LABEL_SIZE = 0.1;
/** Height of the icons over a player's label, measured the same way. */
const ICON_SIZE = 0.045;

type Pawn = {
  index: number;
  group: THREE.Group;
  body: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  nose: THREE.Mesh;
  ring: THREE.Mesh;
  guard: THREE.Mesh;
  label: THREE.Sprite;
  mini: THREE.Sprite;
  elixir: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelTex: THREE.CanvasTexture;
  labelKey: string;
  trail: THREE.Line;
  color: THREE.Color;
};

/** Yalms of scenery kept above the highest ground a player stood on. */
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
    scene.add(new THREE.HemisphereLight(0xcfdcff, 0x2a2c36, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(70, 130, 50);
    scene.add(sun);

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
      // Far enough back that the whole arena fits the view's width.
      const aspect = Math.max(
        0.5,
        wrap.clientWidth / Math.max(1, wrap.clientHeight),
      );
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const dist = Math.max(
        (bx1 - bx0) / 2 / (Math.tan(halfFov) * aspect),
        (by1 - by0) / 2 / Math.tan(halfFov),
      );
      controls.target.set(centerX, groundZ, centerY);
      if (top) {
        camera.position.set(centerX, groundZ + dist * 1.08, centerY + 0.01);
      } else {
        camera.position.set(
          centerX,
          groundZ + dist * 0.72,
          centerY + dist * 0.8,
        );
      }
      controls.update();
    };
    reset(false);
    resetRef.current = reset;

    /* ---------- floor ---------- */
    if (scenery) {
      // The real arena, read from the game files. It is shared between
      // views, so it is only detached on cleanup, never disposed.
      scene.add(scenery);
      // Arenas with a ceiling (Archeia Harmonias, the Clockwork Castletown)
      // would hide the fight, so nothing is drawn above the highest ground
      // anyone stood on plus some headroom.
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
          // With the top off the camera sits outside the hall, so walls are
          // only drawn from the inside: the near one no longer blocks the view.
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
          // Higher ground is lighter, so relief reads even from straight above.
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
        // The plan is dark by design; lift it so lighting has something to shade.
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

    /* ---------- crystal ---------- */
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

    /* ---------- medicine kits and arena events ---------- */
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
    /** Where the label of someone 1.3 yalms in size sits. */
    const NPC_LABEL_Y = 3.6;
    const markGeo = own(new THREE.SphereGeometry(1, 18, 12));
    const discGeo = own(new THREE.CircleGeometry(1, 40));
    const castRingGeo = own(new THREE.RingGeometry(0.85, 1, 48));
    const squareGeo = own(new THREE.PlaneGeometry(2, 2));
    /** A coloured shape on the ground at a spot, with an optional label. */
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
        // A tornado: tall and thin.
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
    /** `icon` is drawn in the middle, under the text, dimmed if `dim`. */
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
      Gold: [0xf0d830, 'ball', 0.5, false],
      Cast: [0xe0453c, 'ring', 5, true],
      // A square mat, and one flip of it.
      TrickFloor: [0xe8e0c8, 'square', TRICK_FLOOR_HALF, false],
      Flip: [0xe02020, 'square', TRICK_FLOOR_HALF, false],
    };
    const NPC_TEXT: Record<string, string> = {
      Yojimbo: 'Yojimbo',
      Onmyoji: 'Onmyoji',
    };
    // A bomb's explosion: a line east-west and one north-south, right across
    // the arena, and the small circle it lands on first.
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
      // Labels are stacked over whoever is casting: their name, then the cast,
      // then the antlion's second one.
      if (m.kind === 'Cast' && m.by && mark.label) {
        mark.label.sprite.position.y = NPC_LABEL_Y;
        mark.label.sprite.center.y = m.label === 'Devour' ? -2 : -1;
      }
      return [
        { m, mark, blast: m.kind === 'Bomb' ? makeBlast(m.x, m.y) : null },
      ];
    });
    /** A flat ring that follows the ground, so ramps do not swallow it. */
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
    // What each cast will hit.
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
    // Limit break, Seraph and turret circles: their size on the ground, with their name above.
    const limitMarks = model.limitCircles.map((c) => {
      const color = new THREE.Color(c.color).getHex();
      const mark = makeMark(color, 'ring', 0.5, true, 1.4);
      place(mark, c.x, c.y);
      const group = new THREE.Group();
      group.add(
        new THREE.Mesh(
          drape(c.x, c.y, 0, c.radius - 0.25),
          flatMat(color, 0.28),
        ),
        new THREE.Mesh(
          drape(c.x, c.y, c.radius - 0.25, c.radius),
          flatMat(color, 0.95),
        ),
      );
      group.visible = false;
      scene.add(group);
      return { c, mark, group };
    });
    const creatureMarks = (model.creatures ?? []).map((c) => {
      const mark = makeMark(0x804080, 'ball', 1.3, true);
      place(mark, c.x, c.y);
      return { c, mark };
    });
    // A geyser in the middle of both sandpits, and its healing circles.
    const geysers = new THREE.Group();
    if (model.heatWaves?.length) {
      const [fill, edge] = [flatMat(0xe0453c, 0.5), flatMat(0xe0453c, 1)];
      SANDPITS.forEach(([gx, gy]) => {
        geysers.add(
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

    /* ---------- players ---------- */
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
    const iconMat = () => {
      const map = own(new THREE.Texture());
      map.colorSpace = THREE.SRGBColorSpace;
      return own(
        new THREE.SpriteMaterial({
          map,
          depthTest: false,
          sizeAttenuation: false,
          transparent: true,
        }),
      );
    };
    const miniMat = iconMat();
    const elixirMat = iconMat();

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

      // Sit on top of the label, whatever the distance.
      const above = (mat: THREE.SpriteMaterial, width: number) => {
        const icon = new THREE.Sprite(mat);
        icon.scale.set(ICON_SIZE * width, ICON_SIZE, 1);
        icon.center.set(0.5, -label.scale.y / ICON_SIZE);
        icon.position.copy(label.position);
        icon.renderOrder = 11;
        icon.visible = false;
        return icon;
      };
      const mini = above(miniMat, 0.75);
      const elixir = above(elixirMat, 1);

      const group = new THREE.Group();
      group.scale.setScalar(PAWN_SCALE);
      group.add(body, nose, ring, guard, label, mini, elixir);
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
        mini,
        elixir,
        labelCanvas,
        labelTex,
        labelKey: '',
        trail,
        color,
      };
    });

    /* ---------- action / target lines ---------- */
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
      const key = [
        Math.round(hp * 50),
        Math.round(s.mp / 500),
        s.shield,
        gauge === undefined ? '' : Math.round(gauge * 100),
        s.dead,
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
      ctx.font = 'bold 22px "Segoe UI", Tahoma, sans-serif';
      const tw = ctx.measureText(text).width;
      const iw = 30;
      const total = iw + (text ? 6 + tw : 0);
      let x = (LABEL_W - total) / 2;
      const cy = 52;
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
        ctx.font = 'bold 22px "Segoe UI", Tahoma, sans-serif';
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
        ctx.font = 'bold 18px "Segoe UI", Tahoma, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeText('KO', LABEL_W / 2, 86);
        ctx.fillStyle = '#ff5a4d';
        ctx.fillText('KO', LABEL_W / 2, 86);
        // The limit gauge is kept through a knockout.
        if (gauge !== undefined) {
          const bw = 170;
          const bx = (LABEL_W - bw) / 2;
          ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
          ctx.fillRect(bx - 2, 96, bw + 4, 8);
          ctx.fillStyle = limitGaugeColor(gauge);
          ctx.fillRect(bx, 98, bw * gauge, 4);
        }
      } else {
        const bw = 170;
        const bx = (LABEL_W - bw) / 2;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
        ctx.fillRect(bx - 2, 74, bw + 4, gauge === undefined ? 22 : 28);
        ctx.fillStyle = info.barColor;
        ctx.fillRect(bx, 76, bw * hp, 12);
        if (s.shield > 0) {
          ctx.fillStyle = SHIELD;
          ctx.fillRect(bx, 76, bw * Math.min(1, s.shield / 100), 5);
        }
        ctx.fillStyle = MP;
        ctx.fillRect(bx, 90, bw * Math.min(1, s.mp / 10000), 4);
        if (gauge !== undefined) {
          ctx.fillStyle = limitGaugeColor(gauge);
          ctx.fillRect(bx, 96, bw * gauge, 4);
        }
      }
      ctx.globalAlpha = 1;
      // eslint-disable-next-line no-param-reassign
      p.labelTex.needsUpdate = true;
    };

    /* ---------- frame loop ---------- */
    const states: ActorState[] = [];
    const tmp = { x: 0, y: 0, z: 0, h: 0 };
    const followAt = new THREE.Vector3();
    const followDelta = new THREE.Vector3();
    const damage = new THREE.Color(DAMAGE);
    const heal = new THREE.Color(HEAL);
    const select = new THREE.Color(SELECT);
    const grey = new THREE.Color(0x4a4a4a);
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
          p.body.rotation.x = Math.PI / 2;
          p.body.position.y = 0.5;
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
        const showIcon = (
          sprite: THREE.Sprite,
          icon: HTMLImageElement | false | undefined,
        ) => {
          const { map } = sprite.material;
          if (icon && map && map.image !== icon) {
            map.image = icon;
            map.needsUpdate = true;
          }
          // eslint-disable-next-line no-param-reassign
          sprite.visible = Boolean(icon);
        };
        const mini =
          !s.dead &&
          (options.arena ?? true) &&
          isMiniAt(model, p.index, t) &&
          miniIconImage();
        const elixir =
          !s.dead && isCastingElixirAt(model, p.index, t) && kitIconImage();
        showIcon(p.mini, mini);
        showIcon(p.elixir, elixir);
        // Side by side when they have both.
        p.mini.center.x = elixir ? 1.1 : 0.5;
        p.elixir.center.x = mini ? 0 : 0.5;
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
          // Newest first, so a respawn jump just collapses the older points.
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
      /* medicine kits: green while on the ground, a countdown while away */
      const showKits =
        (options.kits ?? true) && t >= model.start + KIT_SPAWN_MS;
      kitMarks.forEach(({ kit, mark }) => {
        mark.group.visible = showKits;
        if (!showKits) return;
        const left = kitCooldown(kit, t);
        mark.mat.color.setHex(left > 0 ? 0x505050 : 0x46a03f);
        mark.mat.emissive.setHex(left > 0 ? 0x202020 : 0x46a03f);
        mark.mat.opacity = left > 0 ? 0.45 : 1;
        // The elixir icon, with the seconds left over it while the kit is away.
        const icon = kitIconImage();
        setLabel(
          mark,
          left > 0 ? String(Math.ceil(left)) : icon ? '' : 'Kit',
          icon,
          left > 0,
        );
      });

      /* arena events */
      const showArena = options.arena ?? true;
      geysers.visible = showArena && heatWaveAt(model, t) !== undefined;
      circles.forEach(({ m, group, fill }) => {
        // Fills from the middle, then flashes as it heals.
        const heals = m.end + GEYSER_HEAL_MS;
        group.visible =
          showArena && t >= m.start && t <= heals + GEYSER_FLASH_MS;
        if (!group.visible) return;
        const k = Math.min(1, (t - m.start) / Math.max(1, heals - m.start));
        fill.scale.setScalar(Math.max(0.01, GEYSER_RADIUS * k));
        fill.material = k < 1 ? circleFill : circleFlash;
      });
      creatureMarks.forEach(({ c, mark }) => {
        mark.group.visible = showArena && t >= c.start && t <= c.end;
        if (mark.group.visible) setLabel(mark, c.kind);
      });
      limitMarks.forEach(({ c, mark, group }) => {
        const on = showArena && t >= c.start && t < c.end;
        group.visible = on;
        mark.group.visible = on;
        if (on) {
          setLabel(mark, `${c.name} ${Math.ceil((c.end - t) / 1000)}s`);
        }
      });
      ranges.forEach(({ m, group }) => {
        group.visible = showArena && t >= m.start && t <= m.end;
      });
      arenaMarks.forEach(({ m, mark, blast }) => {
        if (blast) {
          const fuse = m.start + BOMB_FUSE_MS - t;
          const impact = m.start + BOMB_IMPACT_MS - t;
          const on = showArena && t >= m.start;
          // The circle is on the ground from the start; the lines are shown
          // faintly from the start and stronger once the game shows them.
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
          // Purple before it flips, then red, fading out.
          mark.group.visible = t <= m.end + 300;
          mark.mat.color.setHex(t < m.start ? 0xa030e0 : 0xe02020);
          const fade = Math.min(
            1,
            Math.max(0, (m.end - t) / Math.max(1, m.end - m.start)),
          );
          mark.mat.opacity = t < m.start ? 0.7 : 0.15 + 0.75 * fade;
          // Just above the mat it belongs to.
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
          // The automata wait off the field until their event.
          if (NPC_TEXT[m.kind] && Math.hypot(px - m.x, py - m.y) < 3) {
            mark.group.visible = false;
            return;
          }
          place(mark, px, py);
        }
        if (m.kind === 'Bomb') {
          const fuse = m.start + BOMB_FUSE_MS - t;
          mark.group.visible = fuse > 0;
          setLabel(mark, String(Math.ceil(fuse / 1000)));
        } else if (m.kind === 'Feather') {
          const launch = m.start + FEATHER_MS - t;
          // Older recordings only have where it first was.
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

    /* ---------- picking ---------- */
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
      })
        .reverse()
        .find((s) => {
          const h = heightAt(terrain, s.x, s.y);
          // Dots float over the ground; the rest lies flat on it.
          if (!s.r) {
            return (
              raycaster.ray.distanceToPoint(hit.set(s.x, h + 1.6, s.y)) < 2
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
      // Pawns are small on screen, so pick with a generous radius.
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
