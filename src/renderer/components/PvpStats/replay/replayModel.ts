/**
 * Turns a raw CC replay (see src/main/CCReplay.ts) into something that can be
 * asked "what did the match look like at time t": interpolated positions,
 * HP/MP, casts, statuses, and who is on which team.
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

/** Game ClassJob row id -> job abbreviation, for players PvpStats missed. */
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

/** Team colour -> HP bar colour (the enemy red is too dark for a thin bar). */
const BAR_COLORS: Record<string, string> = {
  [CC.playerTeam]: '#1e9bff',
  [CC.enemyTeam]: '#ee3030',
};

/** Samples further apart than this are a respawn or teleport, not a walk. */
const TELEPORT_YALMS = 40;
/**
 * A gap longer than this means they stood still (unchanged positions are not
 * logged) and then moved, with only the last MOVE_MS of it being travel.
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
  /** `color`, lightened where needed to stay readable as text. */
  textColor: string;
  /** HP bar colour: always the team's, so sides read at a glance. */
  barColor: string;
  isLocal: boolean;
};

export type Span = {
  from: number;
  to: number;
  id: number;
  name: string;
  /** Actor index of whoever applied / is targeted, or -1. */
  other: number;
};

export type ActionEvent = Extract<CCReplayEvent, { k: 'a' }>;
export type DeathEvent = Extract<CCReplayEvent, { k: 'd' }>;

/**
 * Medicine kits, measured over a few hundred logged matches: the first ones
 * appear this long after the gates open, and one comes back this long after
 * it is picked up.
 */
export const KIT_SPAWN_MS = 30_000;
export const KIT_RESPAWN_MS = 30_000;
/**
 * Only for an arena with no known spots: pickups closer together than this
 * (yalms) are the same kit.
 */
const KIT_RADIUS = 3;
/**
 * A pickup further than this from every kit is not matched to any. Kits are
 * at least 28 yalms apart, and of 574 recorded pickups 95% were within 8
 * yalms of one and all but one within 17.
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
 * Where every medicine kit is, by TerritoryType id (normal and custom match):
 * game X and Z. Read from combat logs of 661 matches in December 2026: each
 * is where the kit object appeared, the same place every time. Mirrors
 * MedicineKitData.cs in the plugin; keep the two in step.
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
  /** In order; `t` is ms since t0. */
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
 * Put each pickup on the kit nearest the player, one kit per known spot.
 * The nearest wins unless it is still coming back and another in reach is
 * not. A kit nobody took is still there, with no pickups.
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
      // A second of slack for the time the pickup took to reach us.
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
 * Kits for a replay. On an arena with known spots each pickup goes to the
 * nearest one. Anywhere else a kit is put where its first pickup was, and
 * one that is still coming back cannot be the one picked up.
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

/** Seconds until `kit` is back at `t`, or 0 when it is on the ground. */
export const kitCooldown = (kit: Kit, t: number) => {
  let last: number | undefined;
  for (let i = 0; i < kit.pickups.length && kit.pickups[i].t <= t; i++) {
    last = kit.pickups[i].t;
  }
  if (last === undefined) return 0;
  return Math.max(0, (last + KIT_RESPAWN_MS - t) / 1000);
};

/** Something an arena event put on the map; times are ms since t0. */
export type Marker = {
  kind: string;
  id: number;
  start: number;
  end: number;
  x: number;
  y: number;
  /** For things that move: t, x, y repeated. */
  path?: number[];
  /** For a cast: what it is called, who casts it and its reach in yalms. */
  label?: string;
  by?: string;
  radius?: number;
  /** For a feather: who caught it. */
  holder?: { name: string; color: string };
};

/** A bomb explodes this long after it appears. */
export const BOMB_FUSE_MS = 8800;
/** Everyone is launched this long after the feathers appear. */
export const FEATHER_MS = 20_000;
/** The tornadoes are gone this long after the launch. */
export const TORNADO_MS = 36_000;
/** A feather someone caught is gone 23s after it appears, any other after 25s. */
const FEATHER_CAUGHT_MS = 24_000;
/** The game keeps an orb or a pile of gold this long after someone takes it. */
const TAKEN_MS = 3100;
/**
 * Clockwork Castletown's trick floors: square mats this far (yalms) from
 * middle to edge. One flips about 5s after someone steps on it, but the
 * game tells the plugin nothing of the wait, so only the flip is shown: a
 * `Flip` marker starts at the flip and lasts as long as it is drawn.
 */
export const TRICK_FLOOR_HALF = 5;
/** A trick floor is purple this long before it flips. */
export const PURPLE_MS = 3000;

/** A heat wave, and its geysers at the two sandpits, last this long. */
export const HEAT_WAVE_MS = 40_000;
/** The Red Sands sandpits, where the geysers and creatures come up. */
/** Yalms: the geyser itself, and each healing circle around it. */
export const GEYSER_RADIUS = 2;
/** A healing circle heals this long after the game takes it away. */
export const GEYSER_HEAL_MS = 300;
/** How long a healing circle flashes once it heals. */
export const GEYSER_FLASH_MS = 500;
export const SANDPITS: [number, number][] = [
  [52, 8],
  [-52, -8],
];
/**
 * A bomb lands first, hitting a small circle around itself this long after
 * it appears.
 */
export const BOMB_IMPACT_MS = 3700;
export const BOMB_IMPACT_RADIUS = 5;
/**
 * The explosion is a cross: one line east-west and one north-south through
 * the bomb, right across the arena and through walls. Players hit stood
 * within about this far (yalms) of a line's middle.
 */
export const BOMB_LINE_HALF_WIDTH = 5;
/** How long before each the game shows where it will hit: their cast time. */
export const BOMB_TELEGRAPH_MS = 3000;

type CastInfo = { by: string; name: string; radius: number };
/** The arena's casts by action: who casts it and how far it reaches. */
const CASTS: Record<number, CastInfo> = {
  32365: { by: 'Yojimbo', name: 'Tsujigiri', radius: 15 },
  32366: { by: 'Onmyoji', name: 'Onmyojutsu', radius: 0 },
  35751: { by: 'Antlion', name: 'Devour', radius: 6 },
  35752: { by: 'Sabotender', name: '100,000 Needles', radius: 22 },
  35753: { by: 'Acutender', name: 'Therapeutic Needles', radius: 22 },
  35754: { by: 'Antlion', name: 'Landslip', radius: 22 },
};

/**
 * A cast whose action is not known, by who is casting. The antlion casts two
 * at once, told apart by their length.
 */
export const castBy = (caster: string, ms: number): CastInfo | undefined =>
  Object.values(CASTS).find(
    (c) =>
      c.by === caster &&
      (caster !== 'Antlion' || (c.name === 'Devour') === ms > 5500),
  );

/**
 * Names each cast and says how far it reaches, and leaves out the bombs' own
 * casts: their fuse already counts them down.
 */
export const nameCasts = (markers: Marker[]): Marker[] =>
  markers.flatMap((m) => {
    if (m.kind !== 'Cast') return [m];
    let info: CastInfo | undefined;
    if (m.id) {
      info = CASTS[m.id];
      if (!info) return [];
    } else {
      // The creatures stay in the sandpit after their event, so the last of
      // them to arrive is the one casting.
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
/** The creatures are shown from this long before they cast until it lands. */
const CREATURE_BEFORE_MS = 2000;

/** A sandpit creature, while it is part of the match. */
export type Creature = {
  kind: string;
  x: number;
  y: number;
  start: number;
  end: number;
};

/** The sandpit creatures, going by their casts: they wait around otherwise. */
export const creaturesOf = (markers: Marker[]): Creature[] => {
  const found: Creature[] = [];
  markers.forEach((m) => {
    if (m.kind !== 'Cast' || !m.by || !CREATURES.includes(m.by)) return;
    const start = m.start - CREATURE_BEFORE_MS;
    const { end } = m;
    // The antlion casts twice at once.
    const same = found.find(
      (c) =>
        c.kind === m.by &&
        Math.hypot(c.x - m.x, c.y - m.y) < 2 &&
        start <= c.end &&
        end >= c.start,
    );
    if (same) {
      same.start = Math.min(same.start, start);
      same.end = Math.max(same.end, end);
    } else {
      found.push({ kind: m.by, x: m.x, y: m.y, start, end });
    }
  });
  return found;
};

/** Who caught each feather: of those given the boost, the one on it. */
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

/** When each set of feathers appears. The launch comes after. */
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

/** What to count down under the clock at `t`, if anything. */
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

/** When heat waves began, for a replay that only has their healing circles. */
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

/** When the heat wave going on at `t` began, if there is one. */
export const heatWaveAt = (model: ReplayModel, t: number) =>
  model.heatWaves?.find((start) => t >= start && t < start + HEAT_WAVE_MS);

/** Where something that moves is at `t`, going by its kept path. */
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
  // A long gap is waiting, and a long step is a teleport.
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

/** The circle an action leaves on the ground; times are ms since t0. */
export type LimitCircle = {
  name: string;
  tip: string;
  /** Yalms. */
  radius: number;
  x: number;
  y: number;
  start: number;
  end: number;
  /** The color of whoever used it. */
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
 * Each use is logged twice. The first is only the animation: the circle is
 * there from the second, 0.4s later for Salted Earth, 0.6s for Bishop, 0.9s for Mesotes, 1.2s for
 * Seraph and 2.1s for Chocobastion.
 */
const LIMIT_CIRCLE_PAIR_MS = 5000;
/**
 * `ms` is the most it lasts from when it takes effect. Moving Mesotes does
 * not start it over. `status` is what its user has for as long as the circle
 * is there.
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

/** The circles above, from the log alone. */
const limitCirclesOf = (
  replay: CCReplay,
  actors: ActorInfo[],
  statuses: Span[][],
): LimitCircle[] => {
  const found: (LimitCircle & { id: number; by: number })[] = [];
  const used = new Map<string, number>();
  replay.events.forEach((e) => {
    if (e.k !== 'p') return;
    const key = `${e.s}:${e.id}`;
    const first = used.get(key);
    if (first === undefined || e.t - first > LIMIT_CIRCLE_PAIR_MS) {
      // Someone knocked out before the second never gets a circle.
      used.set(key, e.t);
      return;
    }
    used.delete(key);
    const info = CIRCLES[e.id];
    if (!info) return;
    // Its user can lose the status before it takes effect: that ends it.
    // Chocobastion's is given again as it does.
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
      // Moved just as it ran out: that does nothing.
      return;
    }
    if (moved) {
      end = moved.start + info.ms;
      moved.end = Math.min(moved.end, e.t);
    }
    // It goes early if its user loses the status for it, as in a knockout.
    const held = statuses[e.s].filter(
      (s) => s.id === info.status && s.from < end && s.to > e.t,
    );
    if (held.length) end = Math.min(end, Math.max(...held.map((s) => s.to)));
    found.push({
      id: e.id,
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
  // Bigger ones first, so that the smaller are drawn and hovered on top.
  return found.sort((a, b) => b.radius - a.radius);
};

export type ReplayModel = {
  replay: CCReplay;
  actors: ActorInfo[];
  /** Indexes into `actors` of the players, own team first. */
  players: number[];
  crystal: number;
  actions: ActionEvent[];
  deaths: DeathEvent[];
  /** Per actor index. */
  statuses: Span[][];
  casts: Span[][];
  /** ms since t0 of gates opening and match end (falls back to the data). */
  start: number;
  end: number;
  /** Log clock minus PC clock in ms, when both starts are known. */
  clockOffset: number;
  /** Medicine kits picked up; undefined when the plugin did not record them. */
  kits?: Kit[];
  /** Arena objects and casts, from the plugin's replay. */
  markers?: Marker[];
  /** Limit breaks', Seraph's and turrets' circles on the ground. */
  limitCircles: LimitCircle[];
  /** Sandpit creatures, only around their casts. */
  creatures?: Creature[];
  /** When each heat wave begins, ms since t0. */
  heatWaves?: number[];
  /** When each set of feathers appears. */
  winds?: number[];
  /**
   * Per actor index: ms since t0 and percent, repeated. Only for players
   * whose limit gauge the plugin recorded.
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
  dead: boolean;
  target: number;
};

/** Index of the last sample at or before `t` in a flat track, or -1. */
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
  target: -1,
});

/** Where an actor was at `t`. Writes x/y/z/h into `out`; false if unseen. */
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

/** Full state of an actor at `t`, written into `out`. */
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
  const si = actor.shield ? sampleIndex(actor.shield, 2, t) : -1;
  out.shield = si >= 0 ? actor.shield![si * 2 + 1] : 0;
  const ti = sampleIndex(actor.tgt, 2, t);
  out.target = ti >= 0 ? actor.tgt[ti * 2 + 1] : -1;
  /* eslint-enable no-param-reassign */
  return out;
};

/** How full a player's limit gauge is, 0 to 1; undefined if not recorded. */
export const limitGaugeAt = (model: ReplayModel, index: number, t: number) => {
  const track = model.limitGauges[index];
  if (!track) return undefined;
  const i = sampleIndex(track, 2, t);
  return i < 0 ? undefined : track[i * 2 + 1] / 100;
};

/** Index of the first event at or after `t` (events are time ordered). */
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

/** Spans active at `t` (spans are ordered by start). */
/** The status the clockwork onmyoji's gaze gives: 15s, or until a knockout. */
const MINI = 3518;
export const isMiniAt = (model: ReplayModel, actor: number, t: number) =>
  model.statuses[actor].some((s) => s.id === MINI && s.from <= t && t < s.to);

/** Standard-issue Elixir, from the start of the cast until it ends or is cancelled. */
const ELIXIR = 29055;
export const isCastingElixirAt = (
  model: ReplayModel,
  actor: number,
  t: number,
) => spansAt(model.casts[actor], t).some((s) => s.id === ELIXIR);

export const spansAt = (spans: Span[], t: number) =>
  spans.filter((s) => s.from <= t && t < s.to);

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
          // Permanent statuses are logged as 9999s; let "removed" end them.
          to: e.d > 0 && e.d < 9000 ? e.t + e.d * 1000 : Infinity,
          id: e.id,
          name: e.n,
          other: e.g,
        };
        statuses[e.s].push(span);
        openStatus.set(key, span);
        break;
      }
      case 'r': {
        const span = openStatus.get(`${e.s}:${e.id}`);
        if (span && span.to > e.t) span.to = e.t;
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
        const span = e.s >= 0 ? openCast.get(e.s) : undefined;
        if (span && span.id === e.id && span.to > e.t) span.to = e.t;
        break;
      }
      case 'd': {
        deaths.push(e);
        // Death drops every status.
        statuses[e.s].forEach((s) => {
          // eslint-disable-next-line no-param-reassign
          if (s.from <= e.t && s.to > e.t) s.to = e.t;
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
    start,
    end,
    clockOffset,
    limitCircles: limitCirclesOf(replay, actors, statuses),
    limitGauges: actors.map((a) =>
      a.actor.kind === 'player'
        ? limitGauge?.[a.name]?.map((v, i) =>
            i % 2 === 0 ? v + clockOffset - replay.t0 : v,
          )
        : undefined,
    ),
    // The creatures are drawn from their casts instead.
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
          // Custom matches can be played without kits.
          match?.matchType === 'Custom' && pickups.length === 0
            ? undefined
            : replay.zone,
        )
      : undefined,
  };
};

/** Match clock ("1:23", or "-0:05" before the gates open). */
export const matchClock = (model: ReplayModel, t: number) => {
  const s = Math.floor(Math.abs(t - model.start) / 1000);
  const sign = t < model.start && s > 0 ? '-' : '';
  return `${sign}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/* ------------------------------------------------------------------ */
/* What to say about the things on the map                             */
/* ------------------------------------------------------------------ */

export type HoverSpot = {
  x: number;
  y: number;
  /** Yalms from the middle to the edge; 0 for something drawn as a dot. */
  r: number;
  square?: boolean;
  text: string;
};

/** The plugin's words. */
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

/** Everything on the map at `t` that says something when pointed at. */
export const hoverSpots = (
  model: ReplayModel,
  t: number,
  show: { arena: boolean; kits: boolean },
): HoverSpot[] => {
  const spots: HoverSpot[] = [];
  if (show.arena) {
    model.limitCircles.forEach((c) => {
      if (t < c.start || t >= c.end) return;
      spots.push({ x: c.x, y: c.y, r: c.radius, text: c.tip });
    });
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
      spots.push({ x: c.x, y: c.y, r: 0, text: TIPS[c.kind] });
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
      // The automata wait off the field until their event.
      if (
        (m.kind === 'Yojimbo' || m.kind === 'Onmyoji') &&
        Math.hypot(x - m.x, y - m.y) < 3
      ) {
        return;
      }
      const mat = m.kind === 'TrickFloor';
      spots.push({ x, y, r: mat ? TRICK_FLOOR_HALF : 0, square: mat, text });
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

/** Whether a point this far from a spot's middle is on it. */
export const onSpot = (s: HoverSpot, dx: number, dy: number, least: number) =>
  s.square
    ? Math.max(Math.abs(dx), Math.abs(dy)) <= s.r
    : Math.hypot(dx, dy) <= Math.max(s.r, least);

/* ------------------------------------------------------------------ */
/* Terrain                                                             */
/* ------------------------------------------------------------------ */

/**
 * Ground height learned from where players stood. The log has no arena
 * geometry, but ten players running around for five minutes cover the map
 * well enough to recover its ramps and platforms.
 */
export type Terrain = {
  minX: number;
  minY: number;
  cell: number;
  w: number;
  h: number;
  heights: Float32Array;
  /** 1 where a player actually stood. */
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
  // Room for the parts of the arena nobody walked to (spawn rooms, corners).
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

  // Grow heights outward into cells nobody visited.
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

  // Soften the steps between cells; visited cells stay close to the data.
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

/** Ground height at a world position (bilinear). */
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
