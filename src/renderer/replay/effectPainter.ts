import * as THREE from 'three';
import { copyEffect, poseEffect } from './effect';
import { disposeRenderer, getModel, newRenderer } from './models';
import { newPool } from './pool';
import type { Effect } from './scene';

/** Draws effects from above, for the 2D view. */
export const newEffectPainter = () => {
  const renderer = newRenderer({ alpha: true });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0, 300);
  camera.position.y = 100;
  camera.rotation.x = -Math.PI / 2;
  const pool = newPool(scene, (name) =>
    copyEffect(getModel(name)?.object ?? new THREE.Group()),
  );
  return {
    /**
     * In a square `yalms` wide around `x` and `y`. The canvas is reused by the
     * next call.
     */
    draw: (
      effects: Effect[],
      x: number,
      y: number,
      yalms: number,
      pixels: number,
    ) => {
      if (!renderer) return undefined;
      const canvas = renderer.domElement;
      if (canvas.width !== pixels) renderer.setSize(pixels, pixels, false);
      camera.zoom = 1 / yalms;
      camera.updateProjectionMatrix();
      effects.forEach((effect) => {
        const object = pool.take(effect.model);
        object.position.set(effect.x - x, 0, effect.y - y);
        object.rotation.y = effect.turn;
        poseEffect(object, effect.seconds, camera);
      });
      pool.endFrame();
      renderer.render(scene, camera);
      return canvas;
    },
    dispose: () => renderer && disposeRenderer(renderer),
  };
};
