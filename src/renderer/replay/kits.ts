import type { PvpStatsPickup } from 'main/types';

/** First kits spawn this long after the gates open. */
export const KIT_SPAWN_MS = 30_000;
const KIT_RESPAWN_MS = 30_000;
/** For latency. */
const SLACK_MS = 1000;
/**
 * Max distance (yalms) to match a pickup to a kit. Kits are at least 28y apart,
 * and all but one of 574 logged pickups were within 17y.
 */
const REACH = 25;
/** In arenas missing below. Pickups closer than this are the same kit. */
const UNKNOWN_REACH = 3;

/**
 * Kit positions (X, Z) by TerritoryType ids (normal and custom), from the logs
 * of 661 matches (Dec 2026).
 * Keep in sync with MedicineKitData.cs in the plugin.
 */
const ARENAS: { zones: number[]; kits: [number, number][] }[] = [
  // Palaistra
  {
    zones: [1032, 1058],
    kits: [
      [-70, -10],
      [-50, 30],
      [-21.9, 10],
      [21.9, -10],
      [50, -30],
      [70, 10],
    ],
  },
  // Volcanic Heart
  {
    zones: [1033, 1059],
    kits: [
      [-60, 10],
      [-30, -20],
      [30, -20],
      [60, 10],
    ],
  },
  // Cloud Nine
  {
    zones: [1034, 1060],
    kits: [
      [-78.5, 18],
      [-14, 17],
      [14, -17],
      [78.5, -18],
    ],
  },
  // Clockwork Castletown
  {
    zones: [1116, 1117],
    kits: [
      [-60, -23],
      [-30, 0],
      [30, 0],
      [60, 23],
    ],
  },
  // Red Sands
  {
    zones: [1138, 1139],
    kits: [
      [-79, -53.5],
      [0, -50],
      [0, 50],
      [79, 53.5],
    ],
  },
  // Bayside Battleground
  {
    zones: [1293, 1294],
    kits: [
      [50, 90],
      [70, 70],
      [95, 120],
      [105, 80],
      [130, 130],
      [150, 110],
    ],
  },
  // Archeia Harmonias
  {
    zones: [1357, 1358],
    kits: [
      [40, 147.5],
      [81, 100],
      [119, 100],
      [160, 52.5],
    ],
  },
];

type Pickup = Omit<PvpStatsPickup, 'timestamp'> & { t: number };

export type Kit = {
  x: number;
  y: number;
  /** By time, in ms since t0. */
  pickups: { t: number; name: string }[];
};

/** Puts each pickup on the nearest kit that isn't on cooldown. */
export const kitsOf = (pickups: Pickup[], zone?: number): Kit[] => {
  const spots = ARENAS.find((a) => a.zones.includes(zone ?? 0))?.kits;
  const reach = spots ? REACH : UNKNOWN_REACH;
  const kits: Kit[] = (spots ?? []).map(([x, y]) => ({ x, y, pickups: [] }));
  pickups
    .toSorted((a, b) => a.t - b.t)
    .forEach(({ t, x, z, player }) => {
      const near = kits
        .map((kit) => ({ kit, far: Math.hypot(kit.x - x, kit.y - z) }))
        .filter(({ far }) => far <= reach)
        .sort((a, b) => a.far - b.far)
        .map(({ kit }) => kit);
      const isUp = ({ pickups: taken }: Kit) =>
        t - (taken.at(-1)?.t ?? -Infinity) >= KIT_RESPAWN_MS - SLACK_MS;
      const pickup = { t, name: player };
      const kit = near.find(isUp) ?? (spots && near[0]);
      if (kit) kit.pickups.push(pickup);
      else if (!spots) kits.push({ x, y: z, pickups: [pickup] });
    });
  return kits;
};

/** Who took the kit last, and the seconds until it's back. */
export const kitCooldown = ({ pickups }: Kit, t: number) => {
  const last = pickups.findLast((p) => p.t <= t);
  const seconds = last ? (last.t + KIT_RESPAWN_MS - t) / 1000 : 0;
  return last && seconds > 0 ? { by: last.name, seconds } : undefined;
};
