/**
 * The real arena for the 3D replay: terrain and scenery converted from the
 * player's own game files by the main process (see src/main/ArenaModels.ts).
 */
import { useEffect, useState } from 'react';
import { Mesh, MeshStandardMaterial, Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** undefined while loading, null if this PC cannot provide it. */
export type Scenery = Object3D | null | undefined;

const loaded = new Map<number, Promise<Object3D | null>>();

const load = (zone: number) => {
  if (!loaded.has(zone)) {
    loaded.set(
      zone,
      (async () => {
        try {
          const bytes =
            await window.electron.ipcRenderer.getPvpStatsArenaModel(zone);
          if (!bytes) return null;
          const buffer = bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          ) as ArrayBuffer;
          const gltf = await new GLTFLoader().parseAsync(buffer, '');
          gltf.scene.traverse((o) => {
            const mesh = o as Mesh;
            if (!mesh.isMesh) return;
            // Vertex colours carry the game's baked shading.
            (mesh.material as MeshStandardMaterial).vertexColors = true;
            mesh.frustumCulled = false;
          });
          return gltf.scene as Object3D;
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
    scene: Object3D | null;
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
