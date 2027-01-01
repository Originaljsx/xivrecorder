/** Loads the 3D models, which src-tauri downloads from the website. */
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { arenaOf } from 'pvp-log';
import { api } from '../api';
import { isEffect, meshesOf } from './effect';

export const addLights = (scene: THREE.Scene) => {
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(70, 130, 50);
  scene.add(
    new THREE.HemisphereLight(0xcfdcff, 0x2a2c36, 1.5),
    new THREE.AmbientLight(0xffffff, 0.2),
    sun,
  );
};

export const newCanvas = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/** Undefined without WebGL. */
export const newRenderer = (parameters: THREE.WebGLRendererParameters) => {
  try {
    return new THREE.WebGLRenderer({ antialias: true, ...parameters });
  } catch (error) {
    console.warn('[Replay] WebGL unavailable:', error);
    return undefined;
  }
};

/** Without this, the browser runs out of WebGL contexts. */
export const disposeRenderer = (renderer: THREE.WebGLRenderer) => {
  renderer.dispose();
  renderer.forceContextLoss();
};

/** From above, `span` yalms wide and high. North is up. */
export const pictureOf = (
  object: THREE.Object3D,
  middle: THREE.Vector3,
  span: number,
  pixels: number,
) => {
  const renderer = newRenderer({ alpha: true });
  if (!renderer) return undefined;
  const scene = new THREE.Scene();
  addLights(scene);
  const { parent } = object;
  scene.add(object);
  const half = span / 2;
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0, 300);
  camera.position.copy(middle);
  camera.rotation.x = -Math.PI / 2;
  renderer.setPixelRatio(1);
  renderer.setSize(pixels, pixels, false);
  renderer.render(scene, camera);
  const canvas = newCanvas(pixels, pixels);
  canvas.getContext('2d')?.drawImage(renderer.domElement, 0, 0);
  scene.remove(object);
  parent?.add(object);
  disposeRenderer(renderer);
  return canvas;
};

const parse = async (bytes: Uint8Array): Promise<THREE.Object3D> => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(new Uint8Array(bytes).buffer, '');
  return gltf.scene;
};

/**
 * On cloth the vertex colors are only green, only blue or purple. Bayside's sea
 * has real shading that's blue-green.
 */
const isCloth = ({ geometry }: THREE.Mesh) => {
  const colors = geometry.getAttribute('color');
  const mean = (channel: number) => {
    let sum = 0;
    for (let i = 0; i < colors.count; i += 1)
      sum += colors.getComponent(i, channel);
    return sum / colors.count;
  };
  const [r, g, b] = [mean(0), mean(1), mean(2)];
  return g < 0.1 ? b > 0.24 : r < 0.1 && b < 0.1 && g > 0.24;
};

const arenaModel = async (territory: number) => {
  const place = arenaOf(territory);
  return place && api.getModel(`arenas/${place.arena}`);
};

const loadArena = async (zone: number) => {
  const bytes = await arenaModel(zone);
  if (!bytes) return undefined;
  const arena = await parse(bytes);
  meshesOf(arena).forEach((mesh) => {
    const { material } = mesh;
    mesh.frustumCulled = false;
    if (!material.vertexColors) return;
    // The vertex colors are baked shading, except on plants, water and cloth,
    // where they're how it moves.
    if (material.alphaTest || material.transparent || isCloth(mesh)) {
      mesh.material = material.clone();
      mesh.material.vertexColors = false;
    }
  });
  return arena;
};

/** Undefined if there's none, and tried again next time. */
export const cached = <K extends string | number, V>(
  name: string,
  load: (key: K) => Promise<V | undefined>,
) => {
  const running = new Map<K, Promise<V | undefined>>();
  return (key: K) => {
    const known = running.get(key);
    if (known) return known;
    const loading = load(key)
      .catch((error: unknown) => {
        console.warn(`[Replay] ${name} ${key} unavailable:`, error);
        return undefined;
      })
      .then((value) => {
        if (value === undefined) running.delete(key);
        return value;
      });
    running.set(key, loading);
    return loading;
  };
};

/** Keeps the last value of `load` for the current key. */
export const useLoaded = <K, V>(
  load: (key: K) => Promise<V | undefined>,
  key: K | undefined,
) => {
  const [state, setState] = useState<{ key: K; value: V | undefined }>();
  useEffect(() => {
    if (key === undefined) return undefined;
    let live = true;
    void load(key).then((value) => live && setState({ key, value }));
    return () => {
      live = false;
    };
  }, [key]);
  const isLoaded = key !== undefined && state?.key === key;
  return {
    value: isLoaded ? state.value : undefined,
    isLoading: key !== undefined && !isLoaded,
  };
};

/** Cuts off what's above `top`, if it's set. */
export const clipArena = (arena: THREE.Object3D, top?: number) => {
  const cut =
    top === undefined
      ? null
      : [new THREE.Plane(new THREE.Vector3(0, -1, 0), top)];
  meshesOf(arena).forEach(({ material }) => {
    material.clippingPlanes = cut;
    // Only draw walls from the inside, so the near one doesn't block the view.
    material.side = cut ? THREE.FrontSide : THREE.DoubleSide;
    material.needsUpdate = true;
  });
};

const getArena = cached('Arena', loadArena);
export const useArenaModel = (zone: number | undefined) =>
  useLoaded(getArena, zone);

/** The crystal, a creature or part of an arena event. It faces south. */
type StillModel = {
  kind: 'still';
  object: THREE.Object3D;
  /** Largest side in yalms. */
  size: number;
  /** Top, in yalms above the ground. */
  top: number;
  /** From above, `span` yalms wide and high, with its origin in the middle. */
  picture: HTMLCanvasElement | undefined;
  span: number;
};
/** See effect.ts. */
type EffectModel = { kind: 'effect'; object: THREE.Object3D };
type Model = StillModel | EffectModel;

const ENOUGH = { least: 48, scale: 1 };
/** Pickups, since there can be many at once. */
const PICKUP = { least: 28, scale: 1 };
/** Never bigger than their model. */
const REAL_SIZE = { least: 0, scale: 1 };
/**
 * Zoomed out, they're drawn bigger than they are, `least` pixels. Same as on the
 * website.
 */
const SIZES: Partial<Record<string, typeof ENOUGH>> = {
  // In the way at its real size.
  crystal: { least: 30, scale: 0.5 },
  feather: { least: 38, scale: 1 },
  gold: PICKUP,
  bomborb: PICKUP,
  swiftorb: PICKUP,
  seraph: REAL_SIZE,
  bishop: REAL_SIZE,
};

/** `zoom` is pixels per yalm. */
export const scaleOf = (name: string, { size }: StillModel, zoom: number) => {
  const { least, scale } = SIZES[name] ?? ENOUGH;
  return Math.max(scale, least / size / zoom);
};

/** Makes the parts named "face" always turn to the camera, like in the game. */
const faceCamera = (model: THREE.Object3D) =>
  meshesOf(model)
    .filter(({ material }) => material.name === 'face')
    .forEach((mesh) => {
      const box = new THREE.Box3().setFromObject(mesh);
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: mesh.material.map, depthWrite: false }),
      );
      box.getCenter(sprite.position);
      sprite.scale.setScalar(box.max.x - box.min.x);
      mesh.removeFromParent();
      model.add(sprite);
    });

/**
 * Drawn over the arena and everything in it but the players' names and icons.
 * Otherwise they go through posts and walls.
 */
const ON_TOP: Partial<Record<string, number>> = { swiftorb: 9, feather: 9.5 };

const drawOnTop = (model: THREE.Object3D, order: number) =>
  meshesOf(model).forEach((mesh, i) => {
    // Solid parts go over their own glow.
    const isSolid = !mesh.material.transparent;
    mesh.renderOrder = order + i * 0.05 + (isSolid ? 0.25 : 0);
    mesh.material.depthTest = false;
    mesh.material.transparent = true;
  });

const PICTURE_PX = 512;

const loadModel = async (name: string): Promise<Model | undefined> => {
  const bytes = await api.getModel(`models/${name}`);
  if (!bytes) return undefined;
  const object = await parse(bytes);
  if (isEffect(object)) return { kind: 'effect', object };
  meshesOf(object).forEach(({ material }) => {
    // Unlit ones have no emissive. The others glow, to stand out from the arena.
    if (!(material instanceof THREE.MeshStandardMaterial)) return;
    material.emissiveMap = material.map;
    material.emissive.setScalar(name === 'crystal' ? 1 : 0.4);
  });
  faceCamera(object);
  const order = ON_TOP[name];
  if (order) drawOnTop(object, order);
  const { min, max } = new THREE.Box3().setFromObject(object);
  const span = 2 * Math.max(-min.x, max.x, -min.z, max.z);
  return {
    kind: 'still',
    object,
    size: Math.max(max.x - min.x, max.y - min.y, max.z - min.z),
    top: max.y,
    picture: pictureOf(object, new THREE.Vector3(0, 50, 0), span, PICTURE_PX),
    span,
  };
};

const models = new Map<string, Model>();
/** Undefined until it's loaded with useModels. */
export const getModel = (name: string) => models.get(name);

const loadOnce = async (name: string) => {
  if (models.has(name)) return;
  try {
    const model = await loadModel(name);
    if (model) models.set(name, model);
  } catch (error) {
    console.warn('[Replay] Model unavailable:', name, error);
  }
};

export const useModels = (names: string[]) =>
  useEffect(() => names.forEach((name) => void loadOnce(name)), [names]);
