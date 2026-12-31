/**
 * Animated models, for limit breaks. Same as src/lib/effect.ts on the website. Their
 * parts have their own keys instead of glTF animations, which can't fade or
 * change color.
 */
import * as THREE from 'three';
import { trust } from 'utils/trust';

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

const partOf = (o: THREE.Object3D): Part | undefined => trust(o.userData['fx']);

/** The models only have meshes with one material, all with a color and map. */
type Mesh = THREE.Mesh<
  THREE.BufferGeometry,
  THREE.MeshBasicMaterial | THREE.MeshStandardMaterial
>;
export const meshesOf = (model: THREE.Object3D) => {
  const meshes: Mesh[] = [];
  model.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(trust(o));
  });
  return meshes;
};

export const isEffect = (model: THREE.Object3D) => model.children.some(partOf);

/** Each copy needs its own materials, since they fade on their own. */
export const copyEffect = (model: THREE.Object3D) => {
  const copy = model.clone();
  copy.children.forEach((part) => {
    const { solid = false, cut = false, add, order = 0 } = partOf(part) ?? {};
    meshesOf(part).forEach((mesh) => {
      const material = mesh.material.clone();
      material.depthWrite = solid;
      // The see-through parts of its texture would hide what's behind them.
      if (solid) material.alphaTest = 0.01;
      // Otherwise the ground around them cuts them off.
      material.depthTest = solid || cut;
      if (add) {
        // Additive, but without covering what's behind the 2D view's picture.
        material.blending = THREE.CustomBlending;
        material.blendSrc = THREE.SrcAlphaFactor;
        material.blendDst = THREE.OneFactor;
        material.blendSrcAlpha = THREE.ZeroFactor;
        material.blendDstAlpha = THREE.OneFactor;
      }
      mesh.material = material;
      // Below the players' names and icons.
      mesh.renderOrder = 6 + order / 100;
      // The size of its shape says nothing about where it is.
      mesh.frustumCulled = false;
    });
  });
  return copy;
};

/** Moves its parts to `seconds` after it started. */
export const poseEffect = (
  model: THREE.Object3D,
  seconds: number,
  camera: THREE.Camera,
) => {
  const isAbove = camera instanceof THREE.OrthographicCamera;
  model.updateMatrixWorld();
  const toCamera =
    Math.atan2(
      camera.position.x - model.position.x,
      camera.position.z - model.position.z,
    ) - model.rotation.y;
  model.children.forEach((part) => {
    const fx = partOf(part);
    if (!fx) return;
    const next = fx.keys.findIndex(([at = 0]) => at > seconds);
    const [a, b] = [fx.keys[next - 1], fx.keys[next]];
    part.visible = Boolean(a && b);
    if (!a || !b) return;
    const [from = 0] = a;
    const k = (seconds - from) / ((b[0] ?? 0) - from);
    const mixed = a.map((v, i) => v + ((b[i] ?? 0) - v) * k);
    const [, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] = mixed;
    const [sx, sy, sz, red = 0, green = 0, blue = 0] = mixed.slice(7);
    const opacity = mixed[13] ?? 0;
    part.visible = opacity > 0.004;
    if (!part.visible) return;
    part.position.set(x, y, z);
    // Scales of 0 can't be inverted.
    part.scale.set(sx || 1e-4, sy || 1e-4, sz || 1e-4);
    if (isAbove && fx.flat) part.rotation.set(-Math.PI / 2, ry, rz, 'XYZ');
    else if (fx.face === 2) {
      part.quaternion
        .copy(model.quaternion)
        .invert()
        .multiply(camera.quaternion);
      part.rotateZ(rz);
    } else {
      const turn = fx.face && !isAbove ? toCamera : 0;
      part.rotation.set(rx, ry + turn, rz, 'YXZ');
    }
    meshesOf(part).forEach(({ material }) => {
      material.color.setRGB(red, green, blue);
      material.opacity = opacity;
    });
  });
};
