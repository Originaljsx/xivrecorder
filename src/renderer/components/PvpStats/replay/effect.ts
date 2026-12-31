/**
 * Animated models, for limit breaks. Same as src/lib/effect.ts on the website.
 * Their parts have their own keys instead of glTF animations, which can't fade
 * or change color.
 */
import * as THREE from 'three';

type Part = {
  /** 1 turns to the camera around its upright axis, 2 all the way. */
  face?: number;
  add?: boolean;
  /** Lies down when seen from above. */
  flat?: boolean;
  order?: number;
  /** Hides what's behind it, unlike the light and smoke of the rest. */
  solid?: boolean;
  /** Small enough that only what's in front of it cuts it off. */
  cut?: boolean;
  /** [seconds, position, rotation, scale, color, opacity] */
  keys: number[][];
};
const partOf = (o: THREE.Object3D) => o.userData.fx as Part | undefined;

export const isEffect = (model: THREE.Object3D) => model.children.some(partOf);

/** Each copy needs its own materials, since they fade on their own. */
export const prepareEffect = (model: THREE.Object3D) => {
  model.children.forEach((part) => {
    const fx = partOf(part);
    if (!fx) return;
    part.rotation.order = 'YXZ';
    part.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = (mesh.material as THREE.Material).clone();
      material.depthWrite = Boolean(fx.solid);
      // The see-through parts of its texture would hide what's behind them.
      if (fx.solid) material.alphaTest = 0.01;
      // Otherwise the ground around them cuts them off.
      material.depthTest = Boolean(fx.solid || fx.cut);
      if (fx.add) {
        // Additive, but without covering what's behind the 2D view's picture.
        material.blending = THREE.CustomBlending;
        material.blendSrc = THREE.SrcAlphaFactor;
        material.blendDst = THREE.OneFactor;
        material.blendSrcAlpha = THREE.ZeroFactor;
        material.blendDstAlpha = THREE.OneFactor;
      }
      mesh.material = material;
      // Below the players' names and icons.
      mesh.renderOrder = 6 + (fx.order ?? 0) / 100;
      // The size of its shape says nothing about where it is.
      mesh.frustumCulled = false;
    });
  });
};

/** Moves its parts to `time` seconds after it started. */
export const poseEffect = (
  model: THREE.Object3D,
  time: number,
  camera: THREE.Camera,
  above: boolean,
) => {
  const at = model.getWorldPosition(new THREE.Vector3());
  const toCamera =
    Math.atan2(camera.position.x - at.x, camera.position.z - at.z) -
    model.rotation.y;
  model.children.forEach((part) => {
    const fx = partOf(part);
    if (!fx) return;
    const { keys, face, flat } = fx;
    const next = keys.findIndex((k) => k[0] > time);
    part.visible = next > 0;
    if (!part.visible) return;
    const [a, b] = [keys[next - 1], keys[next]];
    const k = (time - a[0]) / (b[0] - a[0]);
    const [, x, y, z, rx, ry, rz, sx, sy, sz, red, green, blue, opacity] =
      a.map((v, i) => v + (b[i] - v) * k);
    part.visible = opacity > 0.004;
    part.position.set(x, y, z);
    part.scale.set(sx || 1e-4, sy || 1e-4, sz || 1e-4);
    if (above && flat) part.rotation.set(-Math.PI / 2, ry, rz, 'XYZ');
    else if (face === 2) {
      part.quaternion
        .copy(model.quaternion)
        .invert()
        .multiply(camera.quaternion);
      part.rotateZ(rz);
    } else {
      part.rotation.set(rx, ry + (face && !above ? toCamera : 0), rz, 'YXZ');
    }
    part.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as THREE.MeshBasicMaterial;
      material.color.setRGB(red, green, blue);
      material.opacity = opacity;
    });
  });
};

/** Width and height of what `effectPainter` usually draws, in yalms. */
export const EFFECT_YALMS = 40;
/** Same for the ones that start with a ground circle. */
export const PLACED_YALMS = 24;
const EFFECT_PX = 1024;

/** Draws effects from above, for the 2D view. */
export const effectPainter = () => {
  let renderer: THREE.WebGLRenderer | null | undefined;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0, 300);
  camera.position.y = 100;
  camera.rotation.x = -Math.PI / 2;
  camera.updateMatrixWorld();
  const copies = new Map<THREE.Object3D, THREE.Object3D>();
  return {
    /** Null without WebGL. The canvas is reused by the next call. */
    draw: (
      model: THREE.Object3D,
      time: number,
      turn: number,
      yalms: number,
    ) => {
      if (renderer === undefined) {
        try {
          renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
          renderer.setPixelRatio(1);
          renderer.setSize(EFFECT_PX, EFFECT_PX, false);
        } catch (e) {
          console.warn('[CCReplay] WebGL unavailable:', e);
          renderer = null;
        }
      }
      if (!renderer) return null;
      let copy = copies.get(model);
      if (!copy) {
        copy = model.clone();
        prepareEffect(copy);
        copies.set(model, copy);
      }
      scene.add(copy);
      copy.rotation.y = turn;
      camera.zoom = 1 / yalms;
      camera.updateProjectionMatrix();
      poseEffect(copy, time, camera, true);
      renderer.render(scene, camera);
      scene.remove(copy);
      return renderer.domElement;
    },
    dispose: () => {
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer = undefined;
      copies.clear();
    },
  };
};
