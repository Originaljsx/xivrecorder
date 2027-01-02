/**
 * The arena's events, from the plugin's replay. All times are ms since t0 and
 * all distances are in yalms.
 */
import { t as tr } from '../lang';
import type { ArenaEventInfo, ArenaMarkerInfo } from '../types';
import type { Actor } from './model';
import { pathAt, positionAt, rowAt } from './track';

export const BOMB = {
  /** Spawn to landing, and to the explosion. */
  impactMs: 3700,
  fuseMs: 8800,
  /** Cast time of both hits. */
  telegraphMs: 3000,
  radius: 5,
  /**
   * The explosion is a cross (N-S and E-W) through the bomb that ignores walls.
   * Width estimated from who got hit.
   */
  lineHalf: 5,
};
export const TRICK_FLOOR = {
  half: 5,
  /**
   * Floors flip ~5s after being stepped on, but the client is only told about
   * the flip itself.
   */
  warningMs: 3000,
};
export const GEYSER = {
  radius: 2,
  /** End of cast to heal. */
  healMs: 300,
  flashMs: 500,
};
export const SANDPITS = [
  { x: 52, y: 8 },
  { x: -52, y: -8 },
];
const HEAT_WAVE_MS = 40_000;
/** Feathers spawning to launch. */
export const FEATHER_MS = 20_000;
/** Caught feathers despawn after 23s, the rest after 25s. */
const FEATHER_CAUGHT_MS = 24_000;
/** Tornadoes despawn this long after the launch. */
const TORNADO_MS = 36_000;
/** Orbs and gold stay in the object table this long after pickup. */
const TAKEN_MS = 3100;
/** Drawn over the rest. */
export const ON_TOP = ['Feather', 'SwiftOrb'];
const PICKUPS = ['BombOrb', 'SwiftOrb', 'Gold'];

type Caster = 'Yojimbo' | 'Onmyoji' | 'Antlion' | 'Sabotender' | 'Acutender';
type CastInfo = {
  id: number;
  by: Caster;
  name: string;
  /** 0 if it has no area. */
  radius: number;
};
const CASTS: CastInfo[] = [
  { id: 32365, by: 'Yojimbo', name: 'Tsujigiri', radius: 15 },
  { id: 32366, by: 'Onmyoji', name: 'Onmyojutsu', radius: 0 },
  { id: 35751, by: 'Antlion', name: 'Devour', radius: 6 },
  { id: 35752, by: 'Sabotender', name: '100,000 Needles', radius: 22 },
  { id: 35753, by: 'Acutender', name: 'Therapeutic Needles', radius: 22 },
  { id: 35754, by: 'Antlion', name: 'Landslip', radius: 22 },
];

type Marker = Omit<ArenaMarkerInfo, 'z' | 'path'> & {
  y: number;
  /** t, x, y repeated. */
  path?: number[] | undefined;
};

export type ArenaCast = CastInfo & Pick<Marker, 'start' | 'end' | 'x' | 'y'>;
export type ArenaMarker = Marker & {
  /** Who caught a feather or took a pile of gold. */
  holder?: Actor | undefined;
};
export type Arena = {
  markers: ArenaMarker[];
  casts: ArenaCast[];
  /** When they start. */
  heatWaves: number[];
  /** When their feathers spawn. */
  turbulences: number[];
};

const NOT_CASTERS = ['Cast', 'TrickFloor', 'Flip', 'GeyserCircle'];

/**
 * For older data without the action's id. Creatures stay around after their
 * event, so it's the latest one to arrive.
 */
const casterOf = (cast: Marker, markers: Marker[]) => {
  const arrival = ({ path = [], start }: Marker) =>
    path[rowAt(path, 3, cast.start) * 3] ?? start;
  return markers
    .filter((m) => {
      if (NOT_CASTERS.includes(m.kind)) return false;
      if (m.start > cast.start + 500 || m.end < cast.start - 500) return false;
      const { x, y } = pathAt(m, cast.start);
      return Math.hypot(x - cast.x, y - cast.y) < 2;
    })
    .sort((a, b) => arrival(b) - arrival(a))[0]?.kind;
};

/** The antlion's two casts are told apart by length. */
export const castBy = (caster: string | undefined, ms: number) =>
  CASTS.find(
    ({ by, name }) =>
      by === caster &&
      (caster !== 'Antlion' || (name === 'Devour') === ms > 5500),
  );

/** Without the bomb's, since its fuse already shows the time. */
const castsOf = (markers: Marker[]) =>
  markers.flatMap((m): ArenaCast[] => {
    if (m.kind !== 'Cast') return [];
    const info = m.id
      ? CASTS.find(({ id }) => id === m.id)
      : castBy(casterOf(m, markers), m.end - m.start);
    const { start, end, x, y } = m;
    return info ? [{ ...info, start, end, x, y }] : [];
  });

/** Of the players who got the boost, the one closest to the feather. */
const catcherOf = (
  feather: Marker,
  events: (ArenaEventInfo & { t: number })[],
  players: Actor[],
) => {
  const launch = feather.start + FEATHER_MS;
  if (!feather.path || feather.end - feather.start > FEATHER_CAUGHT_MS)
    return undefined;
  const turbulence = events.find(
    (e) => e.kind === 'Turbulence' && Math.abs(e.t - launch) < 5000,
  );
  const { x, y } = pathAt(feather, launch);
  return players
    .filter(({ name }) => turbulence?.players.includes(name))
    .map((player) => {
      const at = positionAt(player.track, launch);
      return { player, far: at ? Math.hypot(at.x - x, at.y - y) : Infinity };
    })
    .filter(({ far }) => far <= 5)
    .sort((a, b) => a.far - b.far)[0]?.player;
};

/** The first time of each group, `gap` or more after the last one's. */
const firstOfEach = (times: number[], gap: number) =>
  times
    .toSorted((a, b) => a - b)
    .reduce<number[]>((found, t) => {
      if (t > (found.at(-1) ?? -Infinity) + gap) found.push(t);
      return found;
    }, []);

export const arenaOf = (
  markers: Marker[],
  events: (ArenaEventInfo & { t: number })[],
  players: Actor[],
): Arena => {
  const startsOf = (kind: string) =>
    markers.filter((m) => m.kind === kind).map((m) => m.start);
  const heatWaves = events.filter((e) => e.kind === 'HeatWave').map((e) => e.t);
  return {
    casts: castsOf(markers),
    markers: markers
      .filter(({ kind }) => kind !== 'Cast' && !isCreature(kind))
      .map((m) => ({
        ...m,
        end: PICKUPS.includes(m.kind) ? m.end - TAKEN_MS : m.end,
        holder:
          m.kind === 'Feather'
            ? catcherOf(m, events, players)
            : players.find((p) => p.name === m.player),
      })),
    // Some replays only have the healing circles.
    heatWaves: heatWaves.length
      ? heatWaves
      : firstOfEach(startsOf('GeyserCircle'), HEAT_WAVE_MS + 5000),
    turbulences: firstOfEach(startsOf('Feather'), 30_000),
  };
};

/** Always there, so they're only shown while they cast. */
const isCreature = (kind: string) =>
  ['Antlion', 'Sabotender', 'Acutender'].includes(kind);

/** Landslip and Devour start at once, and Devour lands this much later. */
const DEVOUR_MS = 2000;

/**
 * When a creature is shown with its cast. The antlion only shows from when
 * Landslip has landed until Devour does.
 */
export const showsCaster = ({ by, name, start, end }: ArenaCast, t: number) => {
  if (!isCreature(by) || name === 'Landslip' || t > end) return false;
  return t >= (name === 'Devour' ? end - DEVOUR_MS : start);
};

export const isHeatWave = ({ heatWaves }: Arena, t: number) =>
  heatWaves.some((start) => t >= start && t < start + HEAT_WAVE_MS);

/** Countdown shown under the clock. */
export const arenaTimerAt = ({ heatWaves, turbulences }: Arena, t: number) => {
  const left = (starts: number[], ms: number) => {
    const start = starts.find((s) => t >= s && t < s + ms);
    return start === undefined ? 0 : Math.ceil((start + ms - t) / 1000);
  };
  const heat = left(heatWaves, HEAT_WAVE_MS);
  const launch = left(turbulences, FEATHER_MS);
  const tornadoes = left(turbulences, FEATHER_MS + TORNADO_MS);
  if (heat)
    return {
      name: 'Heat Wave',
      icon: 214990,
      text: `${heat}s`,
      tip: 'Heat waves\nHeat waves atop the Red Sands will deal damage over time to all competitors.',
    };
  if (launch)
    return {
      name: 'Turbulence',
      icon: 214981,
      text: tr('Launch {0}s', launch),
      tip: 'Turbulence\nPlayers cast up into the air by turbulence will take damage upon being returned unceremoniously to the ground.\nBlack chocobo feathers grant a soft landing, nullifying the typical damage taken from turbulence.\nThose who do not wish to go flying can negate the effects of turbulence by using Guard.',
    };
  if (tornadoes)
    return {
      name: 'Turbulence',
      icon: 214981,
      text: tr('Tornadoes {0}s', tornadoes),
      tip: 'Twister\nStumbling into these twisters will result in damage and knockback.',
    };
  return undefined;
};
