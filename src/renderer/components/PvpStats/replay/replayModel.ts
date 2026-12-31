/**
 * Turns a raw replay (src/main/CCReplay.ts) into the state of the match at any
 * time.
 */
import {
  CCReplay,
  CCReplayActor,
  CCReplayEvent,
  PvpStatsArenaEvent,
  PvpStatsMarker,
  PvpStatsMatch,
  PvpStatsPickup,
} from 'main/types';
import { CC, TeamName, getJob, matchPlayers, teamColor } from '../ccData';

/** ClassJob id -> job, for players missing from PvpStats. */
const CLASS_JOBS: Record<number, string> = {
  19: 'PLD',
  20: 'MNK',
  21: 'WAR',
  22: 'DRG',
  23: 'BRD',
  24: 'WHM',
  25: 'BLM',
  27: 'SMN',
  28: 'SCH',
  30: 'NIN',
  31: 'MCH',
  32: 'DRK',
  33: 'AST',
  34: 'SAM',
  35: 'RDM',
  37: 'GNB',
  38: 'DNC',
  39: 'RPR',
  40: 'SGE',
  41: 'VPR',
  42: 'PCT',
};

/** The enemy red is too dark for a thin bar. */
const BAR_COLORS: Record<string, string> = {
  [CC.playerTeam]: '#1e9bff',
  [CC.enemyTeam]: '#ee3030',
};

/** Larger gaps between samples are a respawn or teleport. */
const TELEPORT_YALMS = 40;
/**
 * Standing still isn't logged, so after a longer gap only the last MOVE_MS is
 * movement.
 */
const STILL_MS = 1500;
const MOVE_MS = 700;

export type ActorInfo = {
  index: number;
  actor: CCReplayActor;
  name: string;
  job?: string;
  team?: TeamName;
  color: string;
  /** `color`, lightened where needed to be readable. */
  textColor: string;
  /** Always the team's color. */
  barColor: string;
  isLocal: boolean;
};

export type Span = {
  from: number;
  to: number;
  /** When it would have run out. Statuses only. */
  until?: number;
  id: number;
  name: string;
  /** Actor index of the source or target, or -1. */
  other: number;
  /** Only for the ones in STACKS. */
  stacks?: number;
};

export type ActionEvent = Extract<CCReplayEvent, { k: 'a' }>;
export type DeathEvent = Extract<CCReplayEvent, { k: 'd' }>;

/** First kits spawn this long after the gates open. */
export const KIT_SPAWN_MS = 30_000;
export const KIT_RESPAWN_MS = 30_000;
/**
 * In yalms. Pickups closer than this are the same kit. Only for arenas missing
 * from KIT_SPOTS.
 */
const KIT_RADIUS = 3;
/**
 * Max distance (yalms) to match a pickup to a kit. Kits are at least 28y apart,
 * and all but one of 574 logged pickups were within 17y.
 */
const KIT_SNAP = 25;

const PALAISTRA: [number, number][] = [
  [-70, -10],
  [-50, 30],
  [-21.9, 10],
  [21.9, -10],
  [50, -30],
  [70, 10],
];
const VOLCANIC_HEART: [number, number][] = [
  [-60, 10],
  [-30, -20],
  [30, -20],
  [60, 10],
];
const CLOUD_NINE: [number, number][] = [
  [-78.5, 18],
  [-14, 17],
  [14, -17],
  [78.5, -18],
];
const CLOCKWORK_CASTLETOWN: [number, number][] = [
  [-60, -23],
  [-30, 0],
  [30, 0],
  [60, 23],
];
const RED_SANDS: [number, number][] = [
  [-79, -53.5],
  [0, -50],
  [0, 50],
  [79, 53.5],
];
const BAYSIDE_BATTLEGROUND: [number, number][] = [
  [50, 90],
  [70, 70],
  [95, 120],
  [105, 80],
  [130, 130],
  [150, 110],
];
const ARCHEIA_HARMONIAS: [number, number][] = [
  [40, 147.5],
  [81, 100],
  [119, 100],
  [160, 52.5],
];

/**
 * Kit positions (X, Z) by TerritoryType id (normal and custom), from the logs
 * of 661 matches (Dec 2026).
 * Keep in sync with MedicineKitData.cs in the plugin.
 */
export const KIT_SPOTS: Readonly<Record<number, [number, number][]>> = {
  1032: PALAISTRA,
  1058: PALAISTRA,
  1033: VOLCANIC_HEART,
  1059: VOLCANIC_HEART,
  1034: CLOUD_NINE,
  1060: CLOUD_NINE,
  1116: CLOCKWORK_CASTLETOWN,
  1117: CLOCKWORK_CASTLETOWN,
  1138: RED_SANDS,
  1139: RED_SANDS,
  1293: BAYSIDE_BATTLEGROUND,
  1294: BAYSIDE_BATTLEGROUND,
  1357: ARCHEIA_HARMONIAS,
  1358: ARCHEIA_HARMONIAS,
};

export type Kit = {
  x: number;
  y: number;
  /** Sorted by time. `t` is ms since t0. */
  pickups: { t: number; name: string; color: string }[];
};

type KitPickup = {
  t: number;
  x: number;
  y: number;
  name: string;
  color: string;
};

/**
 * Matches each pickup to the nearest kit that isn't on cooldown. Unused kits
 * are kept.
 */
export const assignKits = (
  spots: [number, number][],
  pickups: KitPickup[],
): Kit[] => {
  const kits: Kit[] = spots.map(([x, y]) => ({ x, y, pickups: [] }));
  [...pickups]
    .sort((a, b) => a.t - b.t)
    .forEach((p) => {
      const near = kits
        .map((k) => ({ k, d: Math.hypot(k.x - p.x, k.y - p.y) }))
        .filter((n) => n.d <= KIT_SNAP)
        .sort((a, b) => a.d - b.d);
      if (near.length === 0) return;
      // 1s of slack for latency.
      const free = near.find(({ k }) => {
        const last = k.pickups[k.pickups.length - 1];
        return !last || p.t - last.t >= KIT_RESPAWN_MS - 1000;
      });
      (free ?? near[0]).k.pickups.push({
        t: p.t,
        name: p.name,
        color: p.color,
      });
    });
  return kits;
};

/**
 * For arenas missing from KIT_SPOTS, places a kit at each new pickup position,
 * skipping kits on cooldown.
 */
export const buildKits = (pickups: KitPickup[], zone?: number): Kit[] => {
  const spots = zone === undefined ? undefined : KIT_SPOTS[zone];
  if (spots) return assignKits(spots, pickups);
  const kits: Kit[] = [];
  [...pickups]
    .sort((a, b) => a.t - b.t)
    .forEach((p) => {
      let best: Kit | undefined;
      let bestDistance = KIT_RADIUS;
      kits.forEach((k) => {
        const d = Math.hypot(k.x - p.x, k.y - p.y);
        const last = k.pickups[k.pickups.length - 1].t;
        if (d <= bestDistance && p.t - last >= KIT_RESPAWN_MS - 1000) {
          best = k;
          bestDistance = d;
        }
      });
      if (!best) {
        best = { x: p.x, y: p.y, pickups: [] };
        kits.push(best);
      }
      best.pickups.push({ t: p.t, name: p.name, color: p.color });
    });
  return kits;
};

/** In seconds, 0 if the kit is up. */
export const kitCooldown = (kit: Kit, t: number) => {
  let last: number | undefined;
  for (let i = 0; i < kit.pickups.length && kit.pickups[i].t <= t; i++) {
    last = kit.pickups[i].t;
  }
  if (last === undefined) return 0;
  return Math.max(0, (last + KIT_RESPAWN_MS - t) / 1000);
};

/** Times are ms since t0. */
export type Marker = {
  kind: string;
  id: number;
  start: number;
  end: number;
  x: number;
  y: number;
  /** t, x, y repeated. Only for markers that move. */
  path?: number[];
  /** Casts only. Radius is in yalms. */
  label?: string;
  by?: string;
  radius?: number;
  /** Who caught a feather or took a pile of gold. */
  holder?: { name: string; color: string };
};

/** Spawn to explosion. */
export const BOMB_FUSE_MS = 8800;
/** Feathers spawning to launch. */
export const FEATHER_MS = 20_000;
/** Tornadoes despawn this long after the launch. */
export const TORNADO_MS = 36_000;
/** Caught feathers despawn after 23s, the rest after 25s. */
const FEATHER_CAUGHT_MS = 24_000;
/** Orbs and gold stay in the object table this long after pickup. */
const TAKEN_MS = 3100;
/** How long to show who took a kit or a pile of gold. */
export const TAKER_MS = 5000;
/**
 * Half the side of a mat, in yalms. Floors flip ~5s after being stepped on, but
 * the client is only told about the flip itself.
 */
export const TRICK_FLOOR_HALF = 5;
/** Shown in purple this long before the flip. */
export const PURPLE_MS = 3000;

export const HEAT_WAVE_MS = 40_000;
/** Yalms, for the geyser and its healing circles. */
export const GEYSER_RADIUS = 2;
/** End of cast to heal. */
export const GEYSER_HEAL_MS = 300;
export const GEYSER_FLASH_MS = 500;
export const SANDPITS: [number, number][] = [
  [52, 8],
  [-52, -8],
];
/** Spawn to landing. */
export const BOMB_IMPACT_MS = 3700;
export const BOMB_IMPACT_RADIUS = 5;
/**
 * In yalms. The explosion is a cross (N-S and E-W) through the bomb that
 * ignores walls. Width estimated from who got hit.
 */
export const BOMB_LINE_HALF_WIDTH = 5;
/** Cast time of both hits. */
export const BOMB_TELEGRAPH_MS = 3000;

type CastInfo = { by: string; name: string; radius: number };
/** By action id. */
const CASTS: Record<number, CastInfo> = {
  32365: { by: 'Yojimbo', name: 'Tsujigiri', radius: 15 },
  32366: { by: 'Onmyoji', name: 'Onmyojutsu', radius: 0 },
  35751: { by: 'Antlion', name: 'Devour', radius: 6 },
  35752: { by: 'Sabotender', name: '100,000 Needles', radius: 22 },
  35753: { by: 'Acutender', name: 'Therapeutic Needles', radius: 22 },
  35754: { by: 'Antlion', name: 'Landslip', radius: 22 },
};

/**
 * Fallback for casts without an action id. The antlion's two casts are told
 * apart by length.
 */
export const castBy = (caster: string, ms: number): CastInfo | undefined =>
  Object.values(CASTS).find(
    (c) =>
      c.by === caster &&
      (caster !== 'Antlion' || (c.name === 'Devour') === ms > 5500),
  );

/**
 * Adds names and ranges, and skips bomb casts since the fuse already shows the
 * timer.
 */
export const nameCasts = (markers: Marker[]): Marker[] =>
  markers.flatMap((m) => {
    if (m.kind !== 'Cast') return [m];
    let info: CastInfo | undefined;
    if (m.id) {
      info = CASTS[m.id];
      if (!info) return [];
    } else {
      // Creatures stay around after their event, so use the latest one.
      let caster: Marker | undefined;
      let arrived = -Infinity;
      markers.forEach((o) => {
        if (['Cast', 'TrickFloor', 'Flip', 'GeyserCircle'].includes(o.kind)) {
          return;
        }
        if (o.start > m.start + 500 || o.end < m.start - 500) return;
        const [x, y] = markerPosition(o, m.start);
        if (Math.hypot(x - m.x, y - m.y) >= 2) return;
        let since = o.start;
        for (let i = 0; i < (o.path?.length ?? 0); i += 3) {
          if (o.path![i] <= m.start) since = o.path![i];
        }
        if (since > arrived) {
          arrived = since;
          caster = o;
        }
      });
      if (caster?.kind === 'Bomb') return [];
      info = caster && castBy(caster.kind, m.end - m.start);
    }
    return [
      { ...m, label: info?.name ?? '', by: info?.by, radius: info?.radius },
    ];
  });

const CREATURES = ['Antlion', 'Sabotender', 'Acutender'];

export type Creature = {
  kind: string;
  x: number;
  y: number;
  start: number;
  end: number;
};

/** Landslip and Devour start at once, and Devour lands this much later. */
const DEVOUR_MS = 2000;

/**
 * These NPCs are always there, so only show them during their casts. The antlion
 * only shows from when Landslip has landed until Devour does.
 */
export const creaturesOf = (markers: Marker[]): Creature[] =>
  markers.flatMap((m) =>
    m.kind === 'Cast' &&
    m.by &&
    CREATURES.includes(m.by) &&
    m.label !== 'Landslip'
      ? {
          kind: m.by,
          x: m.x,
          y: m.y,
          start: m.label === 'Devour' ? m.end - DEVOUR_MS : m.start,
          end: m.end,
        }
      : [],
  );

const takerOf = (name: string, actors: ActorInfo[]) => ({
  name,
  color: actors.find((a) => a.name === name)?.textColor ?? '#ffffff',
});

/** Of the players who got the boost, the one closest to the feather. */
const withHolders = (
  markers: Marker[],
  launches: { t: number; players: string[] }[],
  actors: ActorInfo[],
): Marker[] =>
  markers.map((m) => {
    if (m.kind !== 'Feather' || !m.path) return m;
    if (m.end - m.start > FEATHER_CAUGHT_MS) return m;
    const launch = m.start + FEATHER_MS;
    const [x, y] = markerPosition(m, launch);
    const names = launches.find((l) => Math.abs(l.t - launch) < 5000)?.players;
    let holder: ActorInfo | undefined;
    let nearest = 5;
    const at = { x: 0, y: 0, z: 0, h: 0 };
    actors.forEach((a) => {
      if (a.actor.kind !== 'player' || !names?.includes(a.name)) return;
      if (!samplePosition(a.actor, launch, at)) return;
      const d = Math.hypot(at.x - x, at.y - y);
      if (d <= nearest) {
        nearest = d;
        holder = a;
      }
    });
    return holder
      ? { ...m, holder: { name: holder.name, color: holder.textColor } }
      : m;
  });

/** Times the feathers spawn. */
const windsOf = (markers: Marker[]) => {
  const found: number[] = [];
  markers
    .filter((m) => m.kind === 'Feather')
    .map((m) => m.start)
    .sort((a, b) => a - b)
    .forEach((start) => {
      const last = found[found.length - 1];
      if (last === undefined || start > last + 30_000) found.push(start);
    });
  return found;
};

/** Countdown shown under the clock. */
export const arenaTimerAt = (model: ReplayModel, t: number) => {
  const heat = heatWaveAt(model, t);
  if (heat !== undefined) {
    return {
      kind: 'heat' as const,
      text: `${Math.ceil((heat + HEAT_WAVE_MS - t) / 1000)}s`,
      tip: 'Heat Wave: everyone takes 5,000 every 3s.',
    };
  }
  const wind = model.winds?.find(
    (start) => t >= start && t < start + FEATHER_MS + TORNADO_MS,
  );
  if (wind === undefined) return undefined;
  const launch = wind + FEATHER_MS - t;
  return {
    kind: 'wind' as const,
    text:
      launch > 0
        ? `Launch ${Math.ceil(launch / 1000)}s`
        : `Tornadoes ${Math.ceil((launch + TORNADO_MS) / 1000)}s`,
    tip:
      launch > 0
        ? 'Turbulence: everyone is launched into the air. Be on a feather for Blackfeather Boost and no fall damage.'
        : 'Turbulence: the tornadoes hit for 15,000.',
  };
};

/** For replays that only have the healing circles. */
const heatFrom = (markers: Marker[]) => {
  const found: number[] = [];
  markers
    .filter((m) => m.kind === 'GeyserCircle')
    .map((m) => m.start)
    .sort((a, b) => a - b)
    .forEach((start) => {
      const last = found[found.length - 1];
      if (last === undefined || start > last + HEAT_WAVE_MS + 5000) {
        found.push(start);
      }
    });
  return found;
};

export const heatWaveAt = (model: ReplayModel, t: number) =>
  model.heatWaves?.find((start) => t >= start && t < start + HEAT_WAVE_MS);

/** Position along the saved path. */
/** Marker kinds with a model from the game. */
export const MODEL_KINDS = [
  'Bomb',
  'BombOrb',
  'Feather',
  'Tornado',
  'SwiftOrb',
  'Gold',
  'Yojimbo',
  'Onmyoji',
];
/** How the tornadoes turn. */
export const tornadoTurn = (t: number) => (-t / 1000) * 6;

export const markerPosition = (m: Marker, t: number): [number, number] => {
  const p = m.path;
  if (!p || p.length < 3) return [m.x, m.y];
  let last = p.length - 3;
  for (let i = 0; i + 3 < p.length; i += 3) {
    if (t < p[i + 3]) {
      last = i;
      break;
    }
  }
  if (last + 3 >= p.length) return [p[last + 1], p[last + 2]];
  const span = p[last + 3] - p[last];
  const far = Math.hypot(p[last + 4] - p[last + 1], p[last + 5] - p[last + 2]);
  // Long gaps are waiting, big jumps are teleports.
  if (span > 3000 || far > 30) {
    return t >= p[last + 3]
      ? [p[last + 4], p[last + 5]]
      : [p[last + 1], p[last + 2]];
  }
  const k = Math.min(1, Math.max(0, (t - p[last]) / Math.max(1, span)));
  return [
    p[last + 1] + (p[last + 4] - p[last + 1]) * k,
    p[last + 2] + (p[last + 5] - p[last + 2]) * k,
  ];
};

/** The way it last moved, 0 is south. Before that it's 0. */
export const markerHeading = (m: Marker, t: number) => {
  const p = m.path ?? [];
  const [x, y] = markerPosition(m, t);
  for (let i = p.length - 3; i >= 0; i -= 3) {
    if (p[i] <= t) {
      const [dx, dy] = [x - p[i + 1], y - p[i + 2]];
      if (Math.hypot(dx, dy) > 0.3) return Math.atan2(dx, dy);
    }
  }
  return 0;
};

/** Times are ms since t0. */
export type LimitCircle = {
  /** Of the action. */
  id: number;
  /** Otherwise it's from an ability. */
  lb: boolean;
  name: string;
  tip: string;
  /** In yalms. */
  radius: number;
  x: number;
  y: number;
  start: number;
  end: number;
  /** Color of the caster. */
  color: string;
};

const MESOTES = 29266;
const MESOTES_MOVED = 29267;
const CHOCOBASTION = 39215;
const SUMMON_SERAPH = 29237;
const BISHOP_AUTOTURRET = 29412;
const DOTON = 29514;
const SALTED_EARTH = 29094;
/**
 * Each use is logged twice, and the circle appears with the second line: Salted
 * Earth 0.4s later, Bishop 0.6s, Mesotes 0.9s, Seraph 1.2s, Chocobastion 2.1s.
 */
const LIMIT_CIRCLE_PAIR_MS = 5000;
/**
 * `ms` is the max duration (moving Mesotes doesn't reset it). `status` is what
 * the caster has while it's up.
 */
const MESOTES_CIRCLE = {
  name: 'Mesotes',
  radius: 5,
  ms: 15_100,
  status: 3118,
  tip: "Mesotes: the sage's party takes no damage inside, except from enemies with Lype. Enemies inside get Lype, damage over time. The sage can move it once.",
};
const CHOCOBASTION_CIRCLE = {
  name: 'Chocobastion',
  radius: 8,
  ms: 15_100,
  status: 4116,
  tip: "Chocobastion: the pictomancer's party takes 25% less damage and gets 25% more from healing inside.",
};

const SERAPH_CIRCLE = {
  name: 'Seraph',
  radius: 15,
  ms: 18_900,
  status: 3095,
  tip: "Seraph: the scholar's party gets 10% more from healing actions inside. Seraph also casts Seraphic Veil on party members within 30 yalms.",
};
const BISHOP_CIRCLE = {
  name: 'Bishop',
  radius: 5,
  ms: 9_450,
  status: 3155,
  tip: "Bishop Autoturret: about every 2 seconds it hits enemies inside and gives the machinist's party members inside a barrier.",
};
const DOTON_CIRCLE = {
  name: 'Doton',
  radius: 5,
  ms: 10_100,
  status: 3187,
  tip: 'Doton: damages enemies who enter. The ninja takes 15% less damage inside.',
};
const SALTED_EARTH_CIRCLE = {
  name: 'Salted Earth',
  radius: 5,
  ms: 10_100,
  status: 3036,
  tip: 'Salted Earth: damage over time to enemies inside. The dark knight recovers HP and takes 20% less damage inside. Salt and Darkness hits and binds enemies in it.',
};
const CIRCLES: Record<number, typeof MESOTES_CIRCLE> = {
  [MESOTES]: MESOTES_CIRCLE,
  [MESOTES_MOVED]: MESOTES_CIRCLE,
  [CHOCOBASTION]: CHOCOBASTION_CIRCLE,
  [SUMMON_SERAPH]: SERAPH_CIRCLE,
  [BISHOP_AUTOTURRET]: BISHOP_CIRCLE,
  [DOTON]: DOTON_CIRCLE,
  [SALTED_EARTH]: SALTED_EARTH_CIRCLE,
};

const LIMIT_BREAKS = [MESOTES, MESOTES_MOVED, CHOCOBASTION];

const limitCirclesOf = (
  replay: CCReplay,
  actors: ActorInfo[],
  statuses: Span[][],
): LimitCircle[] => {
  const found: (LimitCircle & { by: number })[] = [];
  const used = new Map<string, number>();
  replay.events.forEach((e) => {
    if (e.k !== 'p') return;
    const key = `${e.s}:${e.id}`;
    const first = used.get(key);
    if (first === undefined || e.t - first > LIMIT_CIRCLE_PAIR_MS) {
      // No circle if they died before the second line.
      used.set(key, e.t);
      return;
    }
    used.delete(key);
    const info = CIRCLES[e.id];
    if (!info) return;
    // Losing the status before it takes effect ends it. Chocobastion's is
    // granted again at that point.
    const own = statuses[e.s].filter((s) => s.id === info.status);
    if (
      own.some((s) => s.to >= first && s.to <= e.t) &&
      !own.some((s) => s.from <= e.t && s.to > e.t)
    ) {
      return;
    }
    let end = e.t + info.ms;
    const moved =
      e.id === MESOTES_MOVED
        ? found.find(
            (c) => c.by === e.s && c.id === MESOTES && e.t < c.start + info.ms,
          )
        : undefined;
    if (
      e.id === MESOTES_MOVED &&
      !(moved && moved.end > e.t) &&
      !statuses[e.s].some(
        (s) => s.id === info.status && s.from <= e.t && s.to > e.t,
      )
    ) {
      // Moving it right as it expires does nothing.
      return;
    }
    if (moved) {
      end = moved.start + info.ms;
      moved.end = Math.min(moved.end, e.t);
    }
    // Ends early if the caster loses the status, e.g. on death.
    const held = statuses[e.s].filter(
      (s) => s.id === info.status && s.from < end && s.to > e.t,
    );
    if (held.length) end = Math.min(end, Math.max(...held.map((s) => s.to)));
    found.push({
      id: e.id,
      lb: LIMIT_BREAKS.includes(e.id),
      by: e.s,
      name: info.name,
      tip: info.tip,
      radius: info.radius,
      x: e.x,
      y: e.y,
      start: e.t,
      end,
      color: actors[e.s].color,
    });
  });
  // Largest first, so small ones stay visible.
  return found.sort((a, b) => b.radius - a.radius);
};

const LIMIT_MODELS: Record<number, string> = {
  [CHOCOBASTION]: 'chocobastion',
  [SUMMON_SERAPH]: 'seraph',
  [BISHOP_AUTOTURRET]: 'bishop',
  [DOTON]: 'doton',
  [MESOTES]: 'mesotesfx',
  [MESOTES_MOVED]: 'mesotesfx',
};

/**
 * The model in a ground circle. Mesotes is orange for enemies in the game, but
 * always blue here.
 */
export const limitModel = (c: LimitCircle) => {
  if (c.id !== SALTED_EARTH) return LIMIT_MODELS[c.id];
  return c.color === CC.enemyTeam ? 'saltredfx' : 'saltbluefx';
};

/** These fill their circle, so it only needs its edge. */
export const FILLS_CIRCLE = [
  'mesotesfx',
  'doton',
  'saltbluefx',
  'saltredfx',
];

export const circleShown = (
  c: LimitCircle,
  options: { lbs?: boolean; abilities?: boolean },
) => (c.lb ? options.lbs : options.abilities) ?? true;

/** A limit break that's an animation. Times are ms. */
type LimitEffect = {
  name: string;
  model: string;
  ms: number;
  /** Starts this long after the action. */
  after?: number;
  /** The range is shown until everyone in it is hit. */
  range?: { radius: number; ms: number; tip: string };
  /** Who it's on, if not the player: the target, or the summoned pet. */
  on?: 'target' | 'pet';
  /** Stops moving with them this long after the action. */
  lands?: number;
  /** Points the way the player faces once it lands. */
  turns?: boolean;
  /** Ends early with this action. */
  until?: number;
  /** Yalms across, if wider than the 2D view's picture usually is. */
  wide?: number;
};
const TERMINAL_TRIGGER = 29131;
/** Demi-Bahamut and Demi-Phoenix use theirs a second after they're summoned. */
const PET_DELAY_MS = 1000;
/** By action id. Same as on the website. */
const LIMIT_EFFECTS: Record<number, LimitEffect[]> = {
  29069: [{ name: 'Phalanx', model: 'phalanx', wide: 50, ms: 3000 }],
  29083: [
    {
      name: 'Primal Scream',
      model: 'primalscream',
      wide: 44,
      ms: 2300,
      lands: 1160,
      turns: true,
    },
  ],
  29097: [
    {
      name: 'Eventide',
      model: 'eventide',
      wide: 72,
      ms: 3900,
      lands: 1070,
      turns: true,
    },
  ],
  29130: [
    {
      name: 'Relentless Rush',
      model: 'relentlessrush',
      ms: 4000,
      until: TERMINAL_TRIGGER,
      range: {
        radius: 6,
        ms: 4000,
        tip: 'Relentless Rush: keeps hitting enemies inside, and each hit makes them take 5% more damage, up to 25%. The gunbreaker takes 25% less.',
      },
    },
  ],
  [TERMINAL_TRIGGER]: [
    {
      name: 'Terminal Trigger',
      model: 'terminaltrigger',
      ms: 2650,
      range: {
        radius: 6,
        ms: 1300,
        tip: 'Terminal Trigger: hits enemies inside at the end of Relentless Rush.',
      },
    },
  ],
  29230: [
    {
      name: 'Afflatus Purgation',
      model: 'purgation',
      wide: 90,
      ms: 3400,
      lands: 890,
      turns: true,
    },
  ],
  29255: [
    {
      name: 'Celestial River',
      model: 'celestialriver',
      ms: 5500,
      lands: 1150,
      range: {
        radius: 15,
        ms: 2500,
        tip: 'Celestial River: allies inside deal and heal 30% more, and enemies inside deal 30% less. It fades over 15 seconds.',
      },
    },
  ],
  29401: [{ name: 'Final Fantasia', model: 'finalfantasia', ms: 3850 }],
  29415: [
    {
      name: "Marksman's Spite",
      model: 'marksmansspite',
      ms: 3650,
      on: 'target',
    },
  ],
  29432: [
    {
      name: 'Contradance',
      model: 'contradance',
      ms: 3500,
      range: {
        radius: 15,
        ms: 2150,
        tip: 'Contradance: seduces enemies inside for 2 seconds once the dance ends. Damage from the dancer adds 2 more, once.',
      },
    },
  ],
  29485: [{ name: 'Meteodrive', model: 'meteodrive', ms: 3650, on: 'target' }],
  // The dragoon still moves for about this long after the action.
  29497: [{ name: 'Sky High', model: 'skyhigh', ms: 2000, lands: 200 }],
  29498: [
    {
      name: 'Sky Shatter',
      model: 'skyshatter',
      ms: 2750,
      lands: 200,
      range: {
        radius: 10,
        ms: 1200,
        tip: 'Sky Shatter: hits enemies inside, for double within 5 yalms. The dragoon gets a barrier.',
      },
    },
  ],
  29515: [
    { name: 'Seiton Tenchu', model: 'seitontenchu', ms: 2300, on: 'target' },
  ],
  29516: [
    { name: 'Seiton Tenchu', model: 'seitontenchu', ms: 2300, on: 'target' },
  ],
  29537: [
    { name: 'Zantetsuken', model: 'zantetsuken', ms: 3500, on: 'target' },
  ],
  29553: [
    {
      name: 'Tenebrae Lemurum',
      model: 'tenebraelemurum',
      ms: 4600,
      lands: 620,
      range: {
        radius: 10,
        ms: 2000,
        tip: 'Tenebrae Lemurum: enemies inside get Hysteria for 2 seconds.',
      },
    },
  ],
  29662: [{ name: 'Soul Resonance', model: 'soulresonance', ms: 3000 }],
  29673: [
    { name: 'Summon Bahamut', model: 'bahamut', ms: 4450 },
    {
      name: 'Megaflare',
      model: 'megaflare',
      wide: 50,
      ms: 4000,
      after: PET_DELAY_MS,
      on: 'pet',
      range: {
        radius: 15,
        ms: 2150,
        tip: 'Megaflare: Demi-Bahamut hits enemies inside for 20,000.',
      },
    },
  ],
  29678: [
    { name: 'Summon Phoenix', model: 'phoenix', ms: 2400 },
    {
      name: 'Everlasting Flight',
      model: 'everlastingflight',
      ms: 4000,
      after: PET_DELAY_MS,
      on: 'pet',
      range: {
        radius: 15,
        ms: 2150,
        tip: 'Everlasting Flight: Demi-Phoenix heals allies inside over 18 seconds, with a larger heal once they fall below 25% HP.',
      },
    },
  ],
  39190: [
    {
      name: 'World-swallower',
      model: 'worldswallower',
      ms: 1650,
      on: 'target',
    },
  ],
  41498: [
    {
      name: 'Southern Cross',
      model: 'southerncross',
      wide: 50,
      ms: 3000,
      on: 'target',
      lands: 930,
      turns: true,
    },
  ],
  41502: [{ name: 'Seraphism', model: 'seraphism', wide: 64, ms: 3350 }],
};
export type LimitUse = LimitEffect & {
  /** Actor index. */
  by: number;
  /** Actor index of who it's on. */
  target: number;
  /** Where the pet is. */
  at?: { x: number; y: number };
  /** ms since t0. */
  start: number;
  /** Color of the caster. */
  color: string;
};

const limitUsesOf = (replay: CCReplay, actors: ActorInfo[]): LimitUse[] => {
  const last = new Map<string, number>();
  return replay.events.flatMap((e) => {
    if (e.k !== 'a' || e.s < 0 || !LIMIT_EFFECTS[e.id]) return [];
    const key = `${e.s}:${e.id}`;
    const before = last.get(key);
    // Logged again when it hits, up to 2.2s later.
    if (before !== undefined && e.t - before < LIMIT_CIRCLE_PAIR_MS) return [];
    last.set(key, e.t);
    const spot = replay.events.find(
      (p) =>
        p.k === 'p' && p.s === e.s && p.id === e.id && Math.abs(p.t - e.t) < 50,
    );
    return LIMIT_EFFECTS[e.id].map((effect) => {
      const end = replay.events.find(
        (u) =>
          u.k === 'a' &&
          u.id === effect.until &&
          u.s === e.s &&
          u.t >= e.t &&
          u.t < e.t + effect.ms,
      );
      return {
        ...effect,
        ms: end ? end.t - e.t : effect.ms,
        by: e.s,
        target: effect.on === 'target' ? (e.g[0]?.[0] ?? e.s) : e.s,
        at:
          effect.on === 'pet' && spot?.k === 'p'
            ? { x: spot.x, y: spot.y }
            : undefined,
        start: e.t + (effect.after ?? 0),
        color: actors[e.s].color,
      };
    });
  });
};

/** The ones playing at `t`, where, and which way they point. */
export const limitUsesAt = (
  model: ReplayModel,
  t: number,
  options: { lbs?: boolean },
) =>
  !(options.lbs ?? true)
    ? []
    : model.limitUses.flatMap((use) => {
        if (t < use.start || t >= use.start + use.ms) return [];
        const landed =
          use.start + (use.lands ?? (use.on === 'pet' ? 0 : Infinity));
        const when = Math.min(t, landed);
        const at = { x: 0, y: 0, z: 0, h: 0 };
        if (!samplePosition(model.actors[use.target].actor, when, at))
          return [];
        // Ends if the player was knocked out before it landed.
        if (
          !use.on &&
          model.deaths.some(
            (d) => d.g === use.by && d.t > use.start && d.t <= when,
          )
        )
          return [];
        const facing = { x: 0, y: 0, z: 0, h: 0 };
        if (use.turns)
          samplePosition(model.actors[use.by].actor, landed, facing);
        const range =
          use.range && t < use.start + use.range.ms ? use.range : undefined;
        const { x, y } = use.at ?? at;
        return [{ use, x, y, z: at.z, turn: facing.h, range }];
      });

/** A target mark on a player, in ms since t0. */
export type SignSpan = { sign: number; from: number; to: number };

export type ReplayModel = {
  replay: CCReplay;
  actors: ActorInfo[];
  /** Actor indexes, own team first. */
  players: number[];
  crystal: number;
  actions: ActionEvent[];
  deaths: DeathEvent[];
  /** By actor index. */
  statuses: Span[][];
  casts: Span[][];
  signs: SignSpan[][];
  /** Actions they used. Empty for older caches. */
  uses: { t: number; id: number }[][];
  /** ms since t0. Falls back to the first and last sample. */
  start: number;
  end: number;
  /** Log clock minus PC clock in ms. */
  clockOffset: number;
  /** Undefined if the plugin didn't record them. */
  kits?: Kit[];
  /** From the plugin's replay. */
  markers?: Marker[];
  limitCircles: LimitCircle[];
  limitUses: LimitUse[];
  creatures?: Creature[];
  /** Start times in ms since t0. */
  heatWaves?: number[];
  /** Spawn times in ms since t0. */
  winds?: number[];
  /**
   * By actor index: ms since t0 and percent, repeated. Undefined if not
   * recorded.
   */
  limitGauges: (number[] | undefined)[];
};

export type ActorState = {
  seen: boolean;
  x: number;
  y: number;
  z: number;
  h: number;
  hp: number;
  maxHp: number;
  mp: number;
  /** Percent of max HP. */
  shield: number;
  /** Also true if they left. */
  dead: boolean;
  left: boolean;
  target: number;
};

/** Last sample at or before `t`, or -1. */
export const sampleIndex = (track: number[], stride: number, t: number) => {
  let lo = 0;
  let hi = track.length / stride - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (track[mid * stride] <= t) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
};

const lerpAngle = (a: number, b: number, k: number) => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * k;
};

export const newActorState = (): ActorState => ({
  seen: false,
  x: 0,
  y: 0,
  z: 0,
  h: 0,
  hp: 0,
  maxHp: 0,
  mp: 0,
  shield: 0,
  dead: false,
  left: false,
  target: -1,
});

/** Writes to `out`. False if the actor hasn't been seen yet. */
export const samplePosition = (
  actor: CCReplayActor,
  t: number,
  out: { x: number; y: number; z: number; h: number },
) => {
  const p = actor.pos;
  if (p.length < 5) return false;
  let i = sampleIndex(p, 5, t);
  if (i < 0) i = 0;
  const a = i * 5;
  const b = a + 5;
  let k = 0;
  if (b < p.length && t > p[a]) {
    const dist = Math.hypot(p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
    if (dist <= TELEPORT_YALMS) {
      const from = p[b] - p[a] > STILL_MS ? p[b] - MOVE_MS : p[a];
      k = t <= from ? 0 : (t - from) / (p[b] - from);
    }
  }
  /* eslint-disable no-param-reassign */
  if (k <= 0) {
    out.x = p[a + 1];
    out.y = p[a + 2];
    out.z = p[a + 3];
    out.h = p[a + 4];
  } else {
    out.x = p[a + 1] + (p[b + 1] - p[a + 1]) * k;
    out.y = p[a + 2] + (p[b + 2] - p[a + 2]) * k;
    out.z = p[a + 3] + (p[b + 3] - p[a + 3]) * k;
    out.h = lerpAngle(p[a + 4], p[b + 4], k);
  }
  /* eslint-enable no-param-reassign */
  return true;
};

const hasLeft = ({ away }: CCReplayActor, t: number) =>
  Boolean(away && sampleIndex(away, 1, t) % 2 === 0);

/** Writes to `out`. */
export const sampleActor = (
  actor: CCReplayActor,
  t: number,
  out: ActorState,
): ActorState => {
  /* eslint-disable no-param-reassign */
  out.seen = samplePosition(actor, t, out);
  const v = actor.vit;
  const vi = sampleIndex(v, 4, t);
  if (vi >= 0) {
    out.hp = v[vi * 4 + 1];
    out.maxHp = v[vi * 4 + 2];
    out.mp = v[vi * 4 + 3];
    out.dead = out.hp <= 0;
  } else {
    out.hp = v.length ? v[1] : 0;
    out.maxHp = v.length ? v[2] : 0;
    out.mp = v.length ? v[3] : 0;
    out.dead = false;
  }
  out.left = hasLeft(actor, t);
  if (out.left) out.dead = true;
  const si = actor.shield ? sampleIndex(actor.shield, 2, t) : -1;
  out.shield = si >= 0 ? actor.shield![si * 2 + 1] : 0;
  const ti = sampleIndex(actor.tgt, 2, t);
  out.target = ti >= 0 ? actor.tgt[ti * 2 + 1] : -1;
  /* eslint-enable no-param-reassign */
  return out;
};

/** 0-1, undefined if not recorded. */
export const limitGaugeAt = (model: ReplayModel, index: number, t: number) => {
  const track = model.limitGauges[index];
  if (!track) return undefined;
  const i = sampleIndex(track, 2, t);
  return i < 0 ? undefined : track[i * 2 + 1] / 100;
};

export const firstEventAt = (events: { t: number }[], t: number) => {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

export type StatusIcon = {
  name: string;
  icon: number;
  tip: string;
  seconds?: number;
};
/**
 * Statuses with an icon over the player, in the order they're shown. `seconds`
 * is for the ones that only start counting down after their animation.
 */
const GUARD_TIP =
  'Damage taken is reduced. All Stun, Heavy, Bind, Silence, Half-asleep, Sleep, Deep Freeze, knockback, and draw-in effects are nullified. Movement speed is reduced.';
const STATUS_ICONS: (StatusIcon & { id: number })[] = [
  { id: 3054, name: 'Guard', icon: 214890, tip: GUARD_TIP },
  { id: 3673, name: 'Guard, halved', icon: 214715, tip: GUARD_TIP },
  {
    id: 1302,
    name: 'Hallowed Ground',
    icon: 212504,
    seconds: 10,
    tip: 'Impervious to most attacks.',
  },
  {
    id: 3039,
    name: 'Undead Redemption',
    icon: 213124,
    seconds: 10,
    tip: 'Most attacks cannot reduce your HP to less than 1. HP is restored with each weaponskill successfully delivered.',
  },
  {
    id: 1240,
    name: 'Chiten',
    icon: 214820,
    seconds: 4,
    tip: 'Damage taken is reduced while countering attacks.',
  },
  {
    id: 4096,
    name: 'Snake Scales',
    icon: 214992,
    tip: 'Though unable to move, damage taken is reduced. All Stun, Heavy, Bind, Silence, Half-asleep, Sleep, Deep Freeze, knockback, and draw-in effects are nullified.',
  },
  {
    id: 3119,
    name: 'Mesotes',
    icon: 214911,
    tip: 'Negating all damage from enemies not under the effect of Lype.',
  },
  {
    id: 3120,
    name: 'Lype',
    icon: 214912,
    tip: 'Sustaining damage over time. Can damage enemies with Mesotes.',
  },
  {
    id: 1301,
    name: 'Guardian',
    icon: 212502,
    tip: 'Under the protection of a party member.',
  },
  {
    id: 3143,
    name: "The Warden's Paean",
    icon: 212611,
    tip: 'Nullifying status afflictions that can be removed by Purify.',
  },
  {
    id: 2178,
    name: "Warden's Grace",
    icon: 212618,
    tip: 'Damage taken is reduced while HP recovered via healing actions is increased. Movement speed is also increased.',
  },
  {
    id: 3248,
    name: 'Resilience',
    icon: 214891,
    tip: 'Nullifying status afflictions that can be removed by Purify, as well as knockback and draw-in effects.',
  },
  {
    id: 3191,
    name: 'Death Link',
    icon: 214944,
    tip: 'Grants the ninja who applied this effect Unsealed Seiton Tenchu if defeated before effect expires.',
  },
  { id: 1343, name: 'Stun', icon: 215004, tip: 'Unable to execute actions.' },
  {
    id: 1347,
    name: 'Silence',
    icon: 215005,
    tip: 'A stifling magic is preventing the use of any actions.',
  },
  {
    id: 3219,
    name: 'Deep Freeze',
    icon: 215637,
    tip: 'Frozen solid and unable to execute actions.',
  },
  {
    id: 3085,
    name: 'Miracle of Nature',
    icon: 214979,
    tip: 'Transfiguration magicks have changed your form. Unable to execute actions and damage taken is increased.',
  },
  {
    id: 3023,
    name: 'Hysteria',
    icon: 215552,
    tip: 'Unable to act on your own free will.',
  },
  {
    id: 3024,
    name: 'Seduced',
    icon: 214889,
    tip: 'Enthralled by an irresistible force and unable to act of your own volition.',
  },
  {
    id: 3174,
    name: 'Meteodrive',
    icon: 214933,
    tip: 'Unable to move or execute actions.',
  },
  { id: 1345, name: 'Bind', icon: 215003, tip: 'Unable to move.' },
  { id: 1344, name: 'Heavy', icon: 215002, tip: 'Movement speed is reduced.' },
];
/** Raise the damage a player deals or takes, in the order they're shown. */
const AMP_ICONS: (StatusIcon & { id: number })[] = [
  {
    id: 3085,
    name: 'Miracle of Nature',
    icon: 214979,
    tip: 'Transfiguration magicks have changed your form. Unable to execute actions and damage taken is increased.',
  },
  {
    id: 3154,
    name: 'Chain Saw',
    icon: 214923,
    tip: 'Damage taken is increased.',
  },
  {
    id: 3053,
    name: 'Relentless Shrapnel',
    icon: 218046,
    tip: 'Damage taken is increased.',
  },
  {
    id: 4283,
    name: 'Shield Smite',
    icon: 214716,
    tip: 'Damage taken is increased.',
  },
  {
    id: 3029,
    name: 'Onslaught',
    icon: 214895,
    tip: 'Damage taken is increased.',
  },
  {
    id: 1406,
    name: 'Chain Stratagem',
    icon: 212809,
    tip: 'Damage taken is increased.',
  },
  {
    id: 1451,
    name: 'Lord of Crowns',
    icon: 214841,
    tip: 'Damage taken is increased.',
  },
  {
    id: 3113,
    name: 'Toxikon',
    icon: 214908,
    tip: 'Damage taken is increased.',
  },
  {
    id: 4303,
    name: 'Dokumori',
    icon: 214726,
    tip: 'Damage taken is increased.',
  },
  {
    id: 4111,
    name: 'Clawed Muse',
    icon: 214707,
    tip: 'Damage taken is increased while HP recovered via healing actions is reduced.',
  },
  {
    id: 3202,
    name: 'Kuzushi',
    icon: 214954,
    tip: 'Damage taken from the samurai who applied this effect is increased.',
  },
  {
    id: 4306,
    name: 'Debana',
    icon: 214729,
    tip: 'Damage taken from the samurai who applied this effect is increased.',
  },
  {
    id: 3242,
    name: 'Monomachy',
    icon: 214822,
    tip: 'Damage taken from the red mage who applied this effect is increased while damage dealt to said red mage is reduced.',
  },
  {
    id: 4099,
    name: 'Noxious Gnash',
    icon: 214995,
    tip: 'Damage taken from the viper who applied this effect is increased.',
  },
  {
    id: 3177,
    name: 'Life of the Dragon',
    icon: 214935,
    tip: 'Damage dealt and damage taken are increased.',
  },
  {
    id: 3105,
    name: 'Celestial River',
    icon: 218327,
    tip: 'Damage dealt and potency of HP restoration actions are increased.',
  },
  {
    id: 3145,
    name: "Heroes' Fantasia",
    icon: 214915,
    tip: 'Damage dealt and movement speed is increased. Limit gauge is gradually filling.',
  },
  {
    id: 3139,
    name: 'Frontline March',
    icon: 212602,
    tip: 'Damage dealt is increased.',
  },
  {
    id: 4119,
    name: 'Star Prism',
    icon: 213812,
    tip: 'Damage dealt is increased.',
  },
  {
    id: 3093,
    name: 'Desperate Measures',
    icon: 212816,
    tip: 'Damage dealt is increased.',
  },
  {
    id: 2282,
    name: 'Embolden',
    icon: 213409,
    tip: 'Damage dealt is increased while damage taken is reduced.',
  },
  {
    id: 2022,
    name: 'Saber Dance',
    icon: 214859,
    tip: 'Damage dealt is increased.',
  },
  {
    id: 1991,
    name: 'Sword Oath',
    icon: 212505,
    tip: 'Damage dealt is increased.',
  },
  {
    id: 3042,
    name: 'No Mercy',
    icon: 213601,
    tip: 'Damage dealt and potency of HP restoration actions are increased. Movement speed is also increased.',
  },
  {
    id: 4109,
    name: 'Pom Muse',
    icon: 214705,
    tip: 'Damage dealt and potency of HP restoration actions are increased.',
  },
];
const MIRACLE_OF_NATURE = 3085;
const CELESTIAL_RIVER = 3105;
/** It loses a stack this often, and the log has the full 15s again each time. */
const RIVER_MS = 5000;

const STATUS_ICON_IDS = new Set(
  [...STATUS_ICONS, ...AMP_ICONS].map((s) => s.id),
);
/** When one status is on, the other isn't shown. They overlap for a moment. */
const REPLACED_BY = new Map([
  [3054, 3673],
  // The Paean becomes Warden's Grace when it blocks or removes something.
  [3143, 2178],
]);
/** Undead Redemption lasts 1.1s longer than the log says. */
const LATE_MS = 1500;

export type PlayerIcon = {
  name: string;
  icon: number;
  tip: string;
  left: number;
};

/** Target marks, in the order the game numbers them. */
const SIGNS = [
  61201, 61202, 61203, 61204, 61205, 61211, 61212, 61213, 61221, 61222, 61231,
  61232, 61233, 61234, 61206, 61207, 61208,
];
/** Icons of the target marks on a player. */
export const signIconsAt = (model: ReplayModel, actor: number, t: number) =>
  model.signs[actor]
    .filter((s) => s.from <= t && t < s.to)
    .map((s) => SIGNS[s.sign]);

/** The game gives this one to follow-up hits, which nobody presses. */
const NO_ICON = 405;
/** Icon of the last action a player pressed. */
export const lastUseIcon = (
  model: ReplayModel,
  actor: number,
  t: number,
  iconOf: (action: number) => number | undefined,
) => {
  const uses = model.uses[actor];
  for (let i = uses.length - 1; i >= 0; i--) {
    const icon = uses[i].t <= t ? iconOf(uses[i].id) : undefined;
    if (icon !== undefined && icon !== NO_ICON) return icon;
  }
  return undefined;
};

const GUARD = 3054;
const GUARD_COOLDOWN_MS = 30_000;
export const GUARD_ACTION_ICON = 9581;

/** Whole seconds until Guard is up, 0 if it is. A knockout resets it. */
export const guardCooldownAt = (
  model: ReplayModel,
  actor: number,
  t: number,
) => {
  const from = model.statuses[actor]
    .filter((s) => s.id === GUARD && s.from <= t)
    .reduce((last, s) => Math.max(last, s.from), -Infinity);
  const left = from + GUARD_COOLDOWN_MS - t;
  if (left <= 0) return 0;
  if (model.deaths.some((d) => d.s === actor && d.t > from && d.t <= t)) {
    return 0;
  }
  return Math.max(1, Math.ceil(left / 1000 - 0.05));
};

/** Mini. 15s, or until death. */
const MINI = 3518;
const MINI_ICON = 215581;
/** From the feather. 30s, or until death. */
const BLACKFEATHER_BOOST = 2995;
const BLACKFEATHER_ICON = 214981;
/** From the green orbs on Cloud Nine. */
const SWIFT_SPRINT = 4385;
const SWIFT_SPRINT_ICON = 214980;
/** From the bomb orbs on Volcanic Heart. */
const HARDCORE = 2994;
/** With one stack. Each one after has the next icon. */
const HARDCORE_ICON = 217670;
const HARDCORE_STACKS = 10;
/** Each orb starts it over with one more stack. The log can repeat one. */
export const hardcoreStacks = (spans: Span[], t: number) => {
  let stacks = 0;
  let last: Span | undefined;
  spans.forEach((s) => {
    if (s.id !== HARDCORE || s.from > t) return;
    if (!last || last.to < s.from) stacks = 1;
    else if (s.until! > last.until! + 500) stacks += 1;
    last = s;
  });
  return Math.min(stacks, HARDCORE_STACKS);
};

const ELIXIR = 29055;
export const ELIXIR_ICON = 9582;
/** Cast time. */
const ELIXIR_MS = 4500;
export const spansAt = (spans: Span[], t: number) =>
  spans.filter((s) => s.from <= t && t < s.to);

/** Icons over a player, with the whole seconds left. Never 0 while it's on. */
export const playerIconsAt = (
  model: ReplayModel,
  actor: number,
  t: number,
  show: { statuses: boolean; arena: boolean; amps?: boolean },
): PlayerIcon[] => {
  const on = spansAt(model.statuses[actor], t);
  const left = (until: number, most = Infinity) =>
    Math.max(1, Math.ceil(Math.min((until - t) / 1000, most) - 0.05));
  const icons: PlayerIcon[] = [];
  if (show.statuses) {
    STATUS_ICONS.forEach(({ id, name, icon, tip, seconds }) => {
      const span = on.find((s) => s.id === id);
      const instead = REPLACED_BY.get(id);
      if (!span || on.some((s) => s.id === instead)) return;
      icons.push({
        name,
        icon,
        tip,
        left: left(span.until ?? span.to, seconds),
      });
    });
  }
  if (show.amps) {
    AMP_ICONS.forEach(({ id, name, icon, tip }) => {
      if (id === MIRACLE_OF_NATURE && show.statuses) return;
      const span = on.find((s) => s.id === id);
      if (!span) return;
      const stacks = span.stacks ?? 1;
      const until = span.until ?? span.to;
      icons.push({
        name,
        // There's one for each number of stacks.
        icon: icon + stacks - 1,
        tip,
        left: left(
          id === CELESTIAL_RIVER
            ? Math.min(until, span.from + RIVER_MS * stacks)
            : until,
        ),
      });
    });
  }
  const mini = show.arena && on.find((s) => s.id === MINI);
  if (mini) {
    icons.push({
      name: 'Mini',
      icon: MINI_ICON,
      tip: 'Shrunk to a fraction of your normal size. Damage dealt and movement speed are reduced, while damage taken is increased.',
      left: left(mini.until!),
    });
  }
  const boost = show.arena && on.find((s) => s.id === BLACKFEATHER_BOOST);
  if (boost) {
    icons.push({
      name: 'Blackfeather Boost',
      icon: BLACKFEATHER_ICON,
      tip: 'Movement speed is increased while weaponskill and spell cast and recast time are reduced.',
      left: left(boost.until!),
    });
  }
  const sprint = show.arena && on.find((s) => s.id === SWIFT_SPRINT);
  if (sprint) {
    icons.push({
      name: 'Swift Sprint',
      icon: SWIFT_SPRINT_ICON,
      tip: 'Movement speed is increased.',
      left: left(sprint.until!),
    });
  }
  const hardcore = show.arena && on.find((s) => s.id === HARDCORE);
  if (hardcore) {
    const stacks = hardcoreStacks(model.statuses[actor], t);
    icons.push({
      name: 'Hardcore',
      icon: HARDCORE_ICON + stacks - 1,
      tip: 'Damage dealt is increased by 5% a stack, up to 10 stacks.',
      left: left(hardcore.until!),
    });
  }
  const elixir = spansAt(model.casts[actor], t).find((s) => s.id === ELIXIR);
  if (elixir) {
    icons.push({
      name: 'Standard-issue Elixir',
      icon: ELIXIR_ICON,
      tip: 'Restores HP and MP to maximum when the cast finishes.',
      left: left(elixir.from + ELIXIR_MS),
    });
  }
  return icons;
};

export const buildModel = (
  replay: CCReplay,
  match?: PvpStatsMatch,
  pickups?: PvpStatsPickup[],
  arena?: { markers?: PvpStatsMarker[]; events?: PvpStatsArenaEvent[] },
  limitGauge?: Record<string, number[]>,
): ReplayModel => {
  const roster = match ? matchPlayers(match) : [];
  const local = match?.localTeam;
  const localName = match
    ? roster.find((p) => `${p.name} ${p.world}`.trim() === match.localPlayer)
        ?.name
    : undefined;

  const actors: ActorInfo[] = replay.actors.map((actor, index) => {
    const p = roster.find((r) => r.name === actor.name);
    const job =
      (p && getJob(p.job)?.abbr) ??
      (actor.job !== undefined ? CLASS_JOBS[actor.job] : undefined);
    let color: string = CC.grey;
    if (actor.kind === 'crystal') color = '#7fe9ff';
    else if (p) color = teamColor(local, p.team);
    return {
      index,
      actor,
      name: actor.name,
      job,
      team: p?.team,
      color,
      textColor: color === CC.enemyTeam ? '#ff6b5e' : color,
      barColor: BAR_COLORS[color] ?? '#b3b3b3',
      isLocal: Boolean(localName && actor.name === localName),
    };
  });

  const teamRank = (a: ActorInfo) => {
    if (!a.team) return 2;
    if (local) return a.team === local ? 0 : 1;
    return a.team === 'Astra' ? 0 : 1;
  };
  const players = actors
    .filter((a) => a.actor.kind === 'player')
    .sort(
      (a, b) =>
        teamRank(a) - teamRank(b) ||
        (getJob(a.job)?.order ?? 99) - (getJob(b.job)?.order ?? 99) ||
        a.name.localeCompare(b.name),
    )
    .map((a) => a.index);

  const statuses: Span[][] = actors.map(() => []);
  const casts: Span[][] = actors.map(() => []);
  const openStatus = new Map<string, Span>();
  const openCast = new Map<number, Span>();
  const signs: SignSpan[][] = actors.map(() => []);
  const openSigns = new Map<number, SignSpan>();
  const uses: ReplayModel['uses'] = actors.map(() => []);
  const actions: ActionEvent[] = [];
  const deaths: DeathEvent[] = [];

  replay.events.forEach((e) => {
    switch (e.k) {
      case 's': {
        const key = `${e.s}:${e.id}`;
        const prev = openStatus.get(key);
        if (prev && prev.to > e.t) prev.to = e.t;
        const span: Span = {
          from: e.t,
          // Permanent statuses are logged as 9999s.
          to: e.d > 0 && e.d < 9000 ? e.t + e.d * 1000 : Infinity,
          until: e.d > 0 && e.d < 9000 ? e.t + e.d * 1000 : Infinity,
          id: e.id,
          name: e.n,
          other: e.g,
          stacks: e.c,
        };
        statuses[e.s].push(span);
        openStatus.set(key, span);
        break;
      }
      case 'r': {
        const span = openStatus.get(`${e.s}:${e.id}`);
        if (!span) break;
        if (span.to > e.t) {
          span.to = e.t;
        } else if (STATUS_ICON_IDS.has(e.id) && e.t - span.to < LATE_MS) {
          span.to = e.t;
          span.until = e.t;
        }
        break;
      }
      case 'c': {
        const span: Span = {
          from: e.t,
          to: e.t + e.d * 1000,
          id: e.id,
          name: e.n,
          other: e.g,
        };
        casts[e.s].push(span);
        openCast.set(e.s, span);
        break;
      }
      case 'x': {
        const span = openCast.get(e.s);
        if (span && span.to > e.t) span.to = e.t;
        break;
      }
      case 'a': {
        actions.push(e);
        if (e.u && e.s >= 0) uses[e.s].push({ t: e.t, id: e.id });
        const span = e.s >= 0 ? openCast.get(e.s) : undefined;
        if (span && span.id === e.id && span.to > e.t) span.to = e.t;
        break;
      }
      case 'm': {
        // Each mark is on one player at a time. It stays through a knockout.
        const span = openSigns.get(e.id);
        if (span) span.to = e.t;
        openSigns.delete(e.id);
        if (!e.on || !SIGNS[e.id]) break;
        const next = { sign: e.id, from: e.t, to: Infinity };
        signs[e.s].push(next);
        openSigns.set(e.id, next);
        break;
      }
      case 'd': {
        deaths.push(e);
        // Statuses drop on death.
        statuses[e.s].forEach((s) => {
          // eslint-disable-next-line no-param-reassign
          if (s.from <= e.t && s.to > e.t) s.to = e.t;
          openStatus.delete(`${e.s}:${s.id}`);
        });
        break;
      }
      default:
    }
  });

  const start = replay.start ?? 0;
  const end = replay.end ?? replay.length;
  const clockOffset =
    replay.start !== undefined && match?.matchStart
      ? replay.t0 + replay.start - match.matchStart
      : 0;

  const markers =
    arena?.markers &&
    nameCasts(
      arena.markers.map((m) => ({
        kind: m.kind,
        id: m.id,
        start: m.start + clockOffset - replay.t0,
        end:
          m.end +
          clockOffset -
          replay.t0 -
          (['BombOrb', 'SwiftOrb', 'Gold'].includes(m.kind) ? TAKEN_MS : 0),
        x: m.x,
        y: m.z,
        path: m.path?.map((v, i) =>
          i % 3 === 0 ? v + clockOffset - replay.t0 : v,
        ),
        holder: m.player ? takerOf(m.player, actors) : undefined,
      })),
    );
  const heatWaves = arena?.events
    ?.filter((e) => e.kind === 'HeatWave')
    .map((e) => e.timestamp + clockOffset - replay.t0);

  return {
    replay,
    actors,
    players,
    crystal: actors.findIndex((a) => a.actor.kind === 'crystal'),
    actions,
    deaths,
    statuses,
    casts,
    signs,
    uses,
    start,
    end,
    clockOffset,
    limitCircles: limitCirclesOf(replay, actors, statuses),
    limitUses: limitUsesOf(replay, actors),
    limitGauges: actors.map((a) =>
      a.actor.kind === 'player'
        ? limitGauge?.[a.name]?.map((v, i) =>
            i % 2 === 0 ? v + clockOffset - replay.t0 : v,
          )
        : undefined,
    ),
    // Drawn from their casts instead.
    markers:
      markers &&
      withHolders(
        markers.filter((m) => !CREATURES.includes(m.kind)),
        (arena?.events ?? [])
          .filter((e) => e.kind === 'Turbulence')
          .map((e) => ({
            t: e.timestamp + clockOffset - replay.t0,
            players: e.players,
          })),
        actors,
      ),
    winds: markers && windsOf(markers),
    creatures: markers && creaturesOf(markers),
    heatWaves: heatWaves?.length ? heatWaves : markers && heatFrom(markers),
    kits: pickups
      ? buildKits(
          pickups.map((p) => ({
            t: p.timestamp + clockOffset - replay.t0,
            x: p.x,
            y: p.z,
            name: p.player,
            color:
              actors.find((a) => a.name === p.player)?.textColor ?? '#ffffff',
          })),
          // Custom matches can disable kits.
          match?.matchType === 'Custom' && pickups.length === 0
            ? undefined
            : replay.zone,
        )
      : undefined,
  };
};

/** "1:23", or "-0:05" before the gates open. */
export const matchClock = (model: ReplayModel, t: number) => {
  const s = Math.floor(Math.abs(t - model.start) / 1000);
  const sign = t < model.start && s > 0 ? '-' : '';
  return `${sign}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Tooltips

export type HoverSpot = {
  x: number;
  y: number;
  /** In yalms, 0 for dots. */
  r: number;
  square?: boolean;
  /** The robots and the Red Sands creatures. */
  tall?: boolean;
  text: string;
};

/** Same text as in the plugin. */
const TIPS: Record<string, string> = {
  Antlion:
    'Red Sands antlion: pulls in everyone in the large circle, then Devour for 99,999 in the small one.',
  Sabotender: 'Sabotender: 100,000 Needles, split between everyone in range.',
  Acutender: 'Acutender: a shield split between everyone in range.',
  Bomb: 'Bomb core: lands in the circle after about 4s for 30,000, then about 5s later explodes for 30,000 in a line east-west and north-south across the whole arena, through walls.',
  TrickFloor:
    'Trick floor: about 5s after someone steps on it, it flips. Anyone on it is thrown and takes 30,000. It is purple for the last 3s, and red when it flips.',
  BombOrb: 'Bomb core orb: Hardcore (+5% damage a stack, 30s) and limit gauge.',
  Feather:
    'Black chocobo feather: be on it at the launch for Blackfeather Boost and no fall damage.',
  Tornado: 'Turbulence: 15,000 a hit.',
  SwiftOrb: 'Green orb: Swift Sprint for 5s.',
  Gold: 'Pile of gold: limit gauge.',
  Yojimbo: 'Clockwork yojimbo: Tsujigiri, about 100,000.',
  Onmyoji:
    'Clockwork onmyoji: its gaze shrinks you for 15s. You are slower, deal about 90% less damage and take about 90% more.',
  GeyserCircle:
    'Healing circle: 15,000 HP and limit gauge for everyone in it when it fills.',
};

export const hoverSpots = (
  model: ReplayModel,
  t: number,
  show: { arena: boolean; kits: boolean; lbs?: boolean; abilities?: boolean },
): HoverSpot[] => {
  const spots: HoverSpot[] = [];
  model.limitCircles.forEach((c) => {
    if (!circleShown(c, show) || t < c.start || t >= c.end) return;
    spots.push({ x: c.x, y: c.y, r: c.radius, text: c.tip });
  });
  limitUsesAt(model, t, show).forEach(({ x, y, range }) => {
    if (range) spots.push({ x, y, r: range.radius, text: range.tip });
  });
  if (show.arena) {
    if (heatWaveAt(model, t) !== undefined) {
      SANDPITS.forEach(([x, y]) =>
        spots.push({
          x,
          y,
          r: GEYSER_RADIUS,
          text: 'Geyser: hits for 15,000 and knocks back. The blue circles around it heal.',
        }),
      );
    }
    model.creatures?.forEach((c) => {
      if (t < c.start || t > c.end) return;
      spots.push({ x: c.x, y: c.y, r: 0, tall: true, text: TIPS[c.kind] });
    });
    model.markers?.forEach((m) => {
      const text = TIPS[m.kind];
      if (!text || t < m.start) return;
      if (m.kind === 'GeyserCircle') {
        if (t <= m.end + GEYSER_HEAL_MS + GEYSER_FLASH_MS) {
          spots.push({ x: m.x, y: m.y, r: GEYSER_RADIUS, text });
        }
        return;
      }
      if (t > m.end + 300) return;
      if (m.kind === 'Bomb' && t >= m.start + BOMB_FUSE_MS) return;
      if (m.kind === 'Feather' && !m.path) return;
      const [x, y] = markerPosition(m, t);
      // Hide until they start moving.
      const tall = m.kind === 'Yojimbo' || m.kind === 'Onmyoji';
      if (tall && Math.hypot(x - m.x, y - m.y) < 3) return;
      const mat = m.kind === 'TrickFloor';
      spots.push({
        x,
        y,
        r: mat ? TRICK_FLOOR_HALF : 0,
        square: mat,
        tall,
        text,
      });
    });
  }
  if (show.kits && t >= model.start + KIT_SPAWN_MS) {
    model.kits?.forEach((kit) =>
      spots.push({
        x: kit.x,
        y: kit.y,
        r: 0,
        text: [
          'Medicine kit',
          ...(kit.pickups.length
            ? kit.pickups.map((p) => `${matchClock(model, p.t)} ${p.name}`)
            : ['Nobody took this one.']),
        ].join('\n'),
      }),
    );
  }
  return spots;
};

export const onSpot = (s: HoverSpot, dx: number, dy: number, least: number) =>
  s.square
    ? Math.max(Math.abs(dx), Math.abs(dy)) <= s.r
    : Math.hypot(dx, dy) <= Math.max(s.r, least);

// Terrain

/**
 * Ground height from where players stood, since the log has no arena geometry.
 */
export type Terrain = {
  minX: number;
  minY: number;
  cell: number;
  w: number;
  h: number;
  heights: Float32Array;
  /** 1 if a player stood there. */
  visited: Uint8Array;
  minZ: number;
  maxZ: number;
};

export const buildTerrain = (replay: CCReplay, cell = 2): Terrain => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const players = replay.actors.filter((a) => a.kind === 'player');
  players.forEach((a) => {
    for (let i = 0; i < a.pos.length; i += 5) {
      minX = Math.min(minX, a.pos[i + 1]);
      maxX = Math.max(maxX, a.pos[i + 1]);
      minY = Math.min(minY, a.pos[i + 2]);
      maxY = Math.max(maxY, a.pos[i + 2]);
    }
  });
  if (!Number.isFinite(minX)) {
    minX = -50;
    maxX = 50;
    minY = -50;
    maxY = 50;
  }
  // Room for areas nobody walked to (spawn rooms, corners).
  const pad = 64;
  minX = Math.floor((minX - pad) / cell) * cell;
  minY = Math.floor((minY - pad) / cell) * cell;
  const w = Math.ceil((maxX + pad - minX) / cell) + 1;
  const h = Math.ceil((maxY + pad - minY) / cell) + 1;
  const sum = new Float32Array(w * h);
  const count = new Uint16Array(w * h);

  players.forEach((a) => {
    for (let i = 0; i < a.pos.length; i += 5) {
      const cx = Math.round((a.pos[i + 1] - minX) / cell);
      const cy = Math.round((a.pos[i + 2] - minY) / cell);
      const c = cy * w + cx;
      if (count[c] < 65535) {
        sum[c] += a.pos[i + 3];
        count[c] += 1;
      }
    }
  });

  const heights = new Float32Array(w * h);
  const visited = new Uint8Array(w * h);
  const known = new Uint8Array(w * h);
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let c = 0; c < w * h; c++) {
    if (count[c] > 0) {
      heights[c] = sum[c] / count[c];
      visited[c] = 1;
      known[c] = 1;
      minZ = Math.min(minZ, heights[c]);
      maxZ = Math.max(maxZ, heights[c]);
    }
  }
  if (!Number.isFinite(minZ)) {
    minZ = 0;
    maxZ = 0;
  }

  // Fill in cells nobody visited from their neighbors.
  let frontier = true;
  for (let pass = 0; pass < w + h && frontier; pass++) {
    frontier = false;
    const add: [number, number][] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c = y * w + x;
        if (known[c]) continue;
        let s = 0;
        let n = 0;
        if (x > 0 && known[c - 1]) (s += heights[c - 1]), n++;
        if (x < w - 1 && known[c + 1]) (s += heights[c + 1]), n++;
        if (y > 0 && known[c - w]) (s += heights[c - w]), n++;
        if (y < h - 1 && known[c + w]) (s += heights[c + w]), n++;
        if (n) add.push([c, s / n]);
      }
    }
    add.forEach(([c, z]) => {
      heights[c] = z;
      known[c] = 1;
    });
    frontier = add.length > 0;
  }

  // Smooth the steps between cells.
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(heights);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const c = y * w + x;
        const avg =
          (heights[c - 1] + heights[c + 1] + heights[c - w] + heights[c + w]) /
          4;
        const keep = visited[c] ? 0.6 : 0.2;
        next[c] = heights[c] * keep + avg * (1 - keep);
      }
    }
    heights.set(next);
  }

  return { minX, minY, cell, w, h, heights, visited, minZ, maxZ };
};

/** Bilinear. */
export const heightAt = (t: Terrain, x: number, y: number) => {
  const fx = Math.min(t.w - 1.001, Math.max(0, (x - t.minX) / t.cell));
  const fy = Math.min(t.h - 1.001, Math.max(0, (y - t.minY) / t.cell));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const kx = fx - x0;
  const ky = fy - y0;
  const c = y0 * t.w + x0;
  const top = t.heights[c] * (1 - kx) + t.heights[c + 1] * kx;
  const bottom = t.heights[c + t.w] * (1 - kx) + t.heights[c + t.w + 1] * kx;
  return top * (1 - ky) + bottom * ky;
};

/** Yalms. Anything higher than this next to a ground circle is a wall. */
const STEP = 1;

/**
 * Height of the highest ground in a circle, without walls. A flat model lower
 * than that would be cut.
 */
export const topAt = (t: Terrain, x: number, y: number, radius: number) => {
  const middle = heightAt(t, x, y);
  let top = middle;
  for (let i = 0; i < 48; i++) {
    const far = (radius * (1 + (i % 3))) / 3;
    const angle = (i * Math.PI) / 24;
    const height = heightAt(
      t,
      x + Math.sin(angle) * far,
      y + Math.cos(angle) * far,
    );
    if (height - middle < STEP) top = Math.max(top, height);
  }
  return top;
};

/** Pixels to keep free around the players, for the gauge and the labels. */
const FREE = { side: 24, top: 84, bottom: 24 };
/** The labels are bigger in 3D. */
const FREE_3D = { side: 48, top: 120, bottom: 24 };

/**
 * The closest view with everywhere the players went in it. The spawns are at
 * the ends, so both teams start at the edges. `zoom` is pixels per yalm.
 * `tilt` and `fov` are for 3D, in radians.
 */
export const startView = (
  t: Terrain,
  w: number,
  h: number,
  lookAt?: { tilt: number; fov: number },
): { x: number; y: number; zoom: number } => {
  const points: [number, number, number][] = [];
  t.visited.forEach((on, c) => {
    if (!on) return;
    points.push([
      t.minX + (c % t.w) * t.cell,
      t.minY + Math.floor(c / t.w) * t.cell,
      t.heights[c] - t.minZ,
    ]);
  });
  const middle = {
    x: t.minX + ((t.w - 1) * t.cell) / 2,
    y: t.minY + ((t.h - 1) * t.cell) / 2,
  };
  const free = lookAt ? FREE_3D : FREE;
  const freeW = Math.max(50, w - 2 * free.side);
  const freeH = Math.max(50, h - free.top - free.bottom);
  if (!points.length) return { ...middle, zoom: Math.min(freeW, freeH) / 100 };
  const sin = lookAt ? Math.sin(lookAt.tilt) : 1;
  const cos = lookAt ? Math.cos(lookAt.tilt) : 0;
  const lens = lookAt ? h / 2 / Math.tan(lookAt.fov / 2) : 0;
  const view = { ...middle, zoom: 0.5 };
  // With perspective, moving the camera changes the sizes, so it takes a few
  // rounds.
  for (let round = 0; round < 40; round++) {
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    points.forEach(([x, y, up]) => {
      const dx = x - view.x;
      const dy = y - view.y;
      const size = lookAt
        ? lens / Math.max(1, lens / view.zoom - up * sin - dy * cos)
        : view.zoom;
      const sx = dx * size;
      const sy = (dy * sin - up * cos) * size;
      left = Math.min(left, sx);
      right = Math.max(right, sx);
      top = Math.min(top, sy);
      bottom = Math.max(bottom, sy);
    });
    view.x += (left + right) / 2 / view.zoom;
    view.y +=
      ((top + bottom) / 2 - (free.top - free.bottom) / 2) / view.zoom / sin;
    view.zoom *=
      Math.min(
        freeW / Math.max(1, right - left),
        freeH / Math.max(1, bottom - top),
      ) ** 0.7;
  }
  return view;
};
