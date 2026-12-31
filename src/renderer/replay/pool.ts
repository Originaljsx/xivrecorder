import type { Object3D } from 'three';

/** Reuses the objects in a scene from one frame to the next. */
export const newPool = <T extends Object3D>(
  scene: Object3D,
  create: (key: string) => T,
) => {
  const pools = new Map<string, { objects: T[]; used: number }>();
  return {
    /** An object not used in this frame yet. */
    take: (key: string) => {
      const pool = pools.get(key) ?? { objects: [], used: 0 };
      pools.set(key, pool);
      const object = pool.objects[pool.used] ?? create(key);
      if (pool.used === pool.objects.length) {
        pool.objects.push(object);
        scene.add(object);
      }
      pool.used += 1;
      object.visible = true;
      return object;
    },
    /** Hides the ones that weren't used. */
    endFrame: () =>
      pools.forEach((pool) => {
        pool.objects.forEach((o, i) => (o.visible = i < pool.used));
        pool.used = 0;
      }),
  };
};
