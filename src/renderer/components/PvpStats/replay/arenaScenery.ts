/** Models for the replay, see src/main/ArenaModels.ts. */
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
// @ts-expect-error Its types need a newer moduleResolution.
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { isEffect } from './effect';

/** Undefined while loading, null if there's none. */
export type Scenery = THREE.Object3D | null | undefined;

/** The arena from above, for the 2D view. */
export type ArenaPicture = {
  canvas: HTMLCanvasElement;
  /** World position of the top left corner. */
  originX: number;
  originY: number;
  /** Width and height in yalms. */
  size: number;
};

const PICTURE_PX = 4096;
const PICTURE_YALMS = 256;
/** Ceilings above this are cut off in the picture. Same as on the website. */
const CEILING = 12;

/**
 * On cloth the vertex colors are only green, only blue or purple. Bayside's sea
 * has real shading that's blue-green.
 */
const moves = (mesh: THREE.Mesh) => {
  const colors = mesh.geometry.getAttribute('color');
  const mean = (channel: number) => {
    let sum = 0;
    for (let i = 0; i < colors.count; i++)
      sum += colors.getComponent(i, channel);
    return sum / colors.count;
  };
  const [r, g, b] = [mean(0), mean(1), mean(2)];
  return g < 0.1 ? b > 0.24 : r < 0.1 && b < 0.1 && g > 0.24;
};

export const addLights = (scene: THREE.Scene) => {
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(70, 130, 50);
  scene.add(
    new THREE.HemisphereLight(0xcfdcff, 0x2a2c36, 1.5),
    new THREE.AmbientLight(0xffffff, 0.2),
    sun,
  );
};

const parse = async (bytes: Uint8Array) => {
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const gltf = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(buffer, '');
  return gltf.scene as THREE.Object3D;
};

const loaded = new Map<number, Promise<THREE.Object3D | null>>();

const load = (zone: number) => {
  if (!loaded.has(zone)) {
    loaded.set(
      zone,
      (async () => {
        try {
          const bytes =
            await window.electron.ipcRenderer.getPvpStatsArenaModel(zone);
          if (!bytes) {
            // Try again next time, they may have been offline.
            loaded.delete(zone);
            return null;
          }
          const scene = await parse(bytes);
          scene.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.frustumCulled = false;
            const material = mesh.material as THREE.MeshStandardMaterial;
            if (!material.vertexColors) return;
            // The vertex colors are baked shading, except on plants, water and
            // cloth, where they're how it moves.
            if (material.alphaTest || material.transparent || moves(mesh)) {
              mesh.material = material.clone();
              mesh.material.vertexColors = false;
            }
          });
          return scene;
        } catch (e) {
          console.warn('[CCReplay] Arena scenery unavailable:', e);
          loaded.delete(zone);
          return null;
        }
      })(),
    );
  }
  return loaded.get(zone)!;
};

export const useArenaScenery = (zone: number | undefined): Scenery => {
  const [state, setState] = useState<{
    zone: number;
    scene: THREE.Object3D | null;
  }>();
  useEffect(() => {
    if (!zone) return undefined;
    let live = true;
    load(zone).then((scene) => live && setState({ zone, scene }));
    return () => {
      live = false;
    };
  }, [zone]);
  if (!zone) return null;
  return state && state.zone === zone ? state.scene : undefined;
};

/** Null without WebGL. */
const takePicture = (
  scenery: THREE.Object3D,
  x: number,
  y: number,
): ArenaPicture | null => {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch (e) {
    console.warn('[CCReplay] WebGL unavailable:', e);
    return null;
  }
  const half = PICTURE_YALMS / 2;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101114);
  addLights(scene);
  scenery.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = mesh.material as THREE.Material;
    material.clippingPlanes = null;
    material.side = THREE.DoubleSide;
    material.needsUpdate = true;
  });
  const parent = scenery.parent;
  scene.add(scenery);
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0, 300);
  camera.position.set(x, CEILING, y);
  camera.rotation.x = -Math.PI / 2;
  renderer.setPixelRatio(1);
  renderer.setSize(PICTURE_PX, PICTURE_PX, false);
  renderer.render(scene, camera);
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE_PX;
  canvas.height = PICTURE_PX;
  canvas
    .getContext('2d')!
    .drawImage(renderer.domElement, 0, 0, PICTURE_PX, PICTURE_PX);
  scene.remove(scenery);
  parent?.add(scenery);
  renderer.dispose();
  renderer.forceContextLoss();
  return { canvas, originX: x - half, originY: y - half, size: PICTURE_YALMS };
};

/** `x` and `y` are the middle of the picture. */
export const useArenaPicture = (
  scenery: Scenery,
  x: number,
  y: number,
): ArenaPicture | null =>
  useMemo(() => (scenery ? takePicture(scenery, x, y) : null), [scenery, x, y]);

/** The crystal, a creature or part of an arena event. It faces south. */
export type Thing = {
  name: string;
  object: THREE.Object3D;
  /** Largest side in yalms. */
  size: number;
  /** Top, in yalms above the ground. */
  top: number;
  /** From above, `span` yalms wide and high, with its origin in the middle. */
  picture: HTMLCanvasElement | null;
  span: number;
  /** An animation, see effect.ts. Has no picture. */
  effect?: boolean;
};
export type Things = ReadonlyMap<string, Thing>;

/**
 * In pixels. Zoomed out, they're drawn bigger than they are, up to this. Same
 * as on the website.
 */
const THING_PX = 48;
/** The crystal is in the way at its real size. */
const CRYSTAL_SCALE = 0.5;
const CRYSTAL_PX = 30;
/** Pickups, since there can be many at once. */
const SMALL = ['gold', 'bomborb', 'swiftorb'];
const SMALL_PX = 28;
const FEATHER_PX = 38;
/** Never bigger than their model. */
const NEVER_BIGGER = ['seraph', 'bishop'];
export const thingScale = (thing: Thing, zoom: number) => {
  if (NEVER_BIGGER.includes(thing.name)) return 1;
  if (thing.name === 'crystal')
    return Math.max(CRYSTAL_SCALE, CRYSTAL_PX / thing.size / zoom);
  if (thing.name === 'feather')
    return Math.max(1, FEATHER_PX / thing.size / zoom);
  const least = SMALL.includes(thing.name) ? SMALL_PX : THING_PX;
  return Math.max(1, least / thing.size / zoom);
};

/** How much they glow, so they stand out from the arena. */
const GLOW = 0.4;
const CRYSTAL_GLOW = 1;
const THING_PICTURE_PX = 512;

const thingPicture = (object: THREE.Object3D, span: number) => {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (e) {
    console.warn('[CCReplay] WebGL unavailable:', e);
    return null;
  }
  const scene = new THREE.Scene();
  addLights(scene);
  scene.add(object);
  const half = span / 2;
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0, 100);
  camera.position.y = 50;
  camera.rotation.x = -Math.PI / 2;
  renderer.setPixelRatio(1);
  renderer.setSize(THING_PICTURE_PX, THING_PICTURE_PX, false);
  renderer.render(scene, camera);
  const canvas = document.createElement('canvas');
  canvas.width = THING_PICTURE_PX;
  canvas.height = THING_PICTURE_PX;
  canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
  scene.remove(object);
  renderer.dispose();
  renderer.forceContextLoss();
  return canvas;
};

/** Makes the parts named "face" always turn to the camera, like in the game. */
const faceCamera = (model: THREE.Object3D) => {
  const faces: [THREE.Mesh, THREE.Sprite][] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const { name, map } = mesh.material as THREE.MeshBasicMaterial;
    if (name !== 'face') return;
    const box = new THREE.Box3().setFromObject(mesh);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map, depthWrite: false }),
    );
    box.getCenter(sprite.position);
    sprite.scale.setScalar(box.max.x - box.min.x);
    faces.push([mesh, sprite]);
  });
  faces.forEach(([mesh, sprite]) => {
    mesh.removeFromParent();
    model.add(sprite);
  });
};

/**
 * Drawn over the arena and everything in it but the players' names and icons,
 * last one highest. Otherwise they go through posts and walls.
 */
const ON_TOP = ['swiftorb', 'feather'];
const onTop = (model: THREE.Object3D, name: string) => {
  let order = 9 + ON_TOP.indexOf(name) / 2;
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = mesh.material as THREE.Material;
    // Solid parts go over their own glow.
    mesh.renderOrder = order + (material.transparent ? 0 : 0.25);
    order += 0.05;
    material.depthTest = false;
    material.transparent = true;
  });
};

const loadedThings = new Map<string, Promise<Thing | null>>();

const loadThing = (name: string) => {
  if (!loadedThings.has(name)) {
    loadedThings.set(
      name,
      (async () => {
        try {
          const bytes =
            await window.electron.ipcRenderer.getPvpStatsReplayModel(name);
          if (!bytes) {
            loadedThings.delete(name);
            return null;
          }
          const object = await parse(bytes);
          if (isEffect(object)) {
            return {
              name,
              object,
              size: 0,
              top: 0,
              picture: null,
              span: 0,
              effect: true,
            };
          }
          object.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            const material = mesh.material as THREE.MeshStandardMaterial;
            // The effects are unlit already.
            if (!material.emissive) return;
            material.emissiveMap = material.map;
            material.emissive.setScalar(
              name === 'crystal' ? CRYSTAL_GLOW : GLOW,
            );
          });
          faceCamera(object);
          if (ON_TOP.includes(name)) onTop(object, name);
          const box = new THREE.Box3().setFromObject(object);
          const { x, y, z } = box.getSize(new THREE.Vector3());
          const span =
            2 *
            Math.max(
              Math.abs(box.min.x),
              Math.abs(box.min.z),
              box.max.x,
              box.max.z,
            );
          return {
            name,
            object,
            size: Math.max(x, y, z),
            top: box.max.y,
            picture: thingPicture(object, span),
            span,
          };
        } catch (e) {
          console.warn('[CCReplay] Model unavailable:', name, e);
          loadedThings.delete(name);
          return null;
        }
      })(),
    );
  }
  return loadedThings.get(name)!;
};

/** The ones that have loaded, by name. */
export const useThings = (names: string[]): Things => {
  const [things, setThings] = useState<Things>(new Map());
  const key = names.join();
  useEffect(() => {
    let live = true;
    setThings(new Map());
    key
      .split(',')
      .filter(Boolean)
      .forEach((name) =>
        loadThing(name).then(
          (thing) =>
            live &&
            thing &&
            setThings((others) => new Map(others).set(name, thing)),
        ),
      );
    return () => {
      live = false;
    };
  }, [key]);
  return things;
};
