import {
  isWholeWay,
  pickupsAt,
  pointAt,
  type Arena,
  type LogMatch,
} from 'pvp-log';
import type { Details } from './build';

/** The results screen, as crates/game-data reads it. */
export type GameRank = {
  tier: number;
  riser: number;
  stars: number;
  credit: number;
};

export type GameResults = {
  /** Epoch ms on the PC's clock. */
  seen: number;
  /** ContentFinderCondition ID. */
  duty?: number;
  /** Seconds. */
  duration: number;
  before: GameRank;
  after: GameRank;
  /** 1 won, 2 lost. */
  result: number;
  /** In 0.1%. */
  progress: [astra: number, umbra: number];
  players: {
    name: string;
    world: number;
    job: number;
    /** 0 is Astra. */
    team: number;
    tier: number;
    kills: number;
    deaths: number;
    assists: number;
    damageDealt: number;
    damageTaken: number;
    hpRestored: number;
    timeOnCrystal: number;
  }[];
};

/** It waits there until it first moves. */
const middleOf = (arena: Arena, [, , , z = 0, heading = 0]: number[]) => {
  const { x, y } = pointAt(arena, 0);
  return [0, x, y, z, heading];
};

/** Someone took a medicine kit. */
export type GameKit = {
  /** Their entity ID. */
  kit: string;
  /** Epoch ms on the server's clock, like in the log. */
  t: number;
};

/** The log doesn't have the kits, but the game says who took one. */
export const withKits = (log: LogMatch, kits: GameKit[]): LogMatch => {
  const taken = kits
    .filter(({ t }) => t >= log.start && t <= log.end)
    .map(({ t, kit }) => ({ t, player: kit }));
  const pickups = pickupsAt(log.replay, taken);
  if (!pickups.length) return log;
  return { ...log, arenaLog: { ...log.arenaLog, pickups } };
};

/** Epoch ms, 0 for Astra or 1 for Umbra, value. */
type Step = [t: number, team: number, value: number];

/** The crystal in a whole match. Times are on the server's clock. */
export type GameCrystal = {
  /** [t, x, y, z, heading] */
  crystal: number[];
  start: number;
  end: number;
  /** In 0.1%. */
  progress: Step[];
  /** In percent. */
  checkpoint: Step[];
};

const SAME_MATCH_MS = 5000;

const byTeam = (steps: Step[], scale: number) => {
  const of = (wanted: number) =>
    steps
      .filter(([, team]) => team === wanted)
      .map(([t, , value]) => ({ t, p: value / scale }));
  return { Astra: of(0), Umbra: of(1) };
};

/** The game always has the crystal, and the log only with OverlayPlugin. */
export const withCrystal = (log: LogMatch, all: GameCrystal[]): LogMatch => {
  const { replay, arena, start, end } = log;
  const seen = all.find(
    (c) =>
      Math.abs(c.start - start) < SAME_MATCH_MS &&
      Math.abs(c.end - end) < SAME_MATCH_MS,
  );
  const old = replay?.actors.find((a) => a.kind === 'crystal');
  if (!seen || !replay || !old) return log;
  const pos = middleOf(arena, seen.crystal).concat(
    seen.crystal.map((v, i) => (i % 5 ? v : Math.max(0, v - replay.t0))),
  );
  if (!isWholeWay(arena, pos)) return log;
  return {
    ...log,
    progress: {
      furthest: byTeam(seen.progress, 10),
      checkpoint: byTeam(seen.checkpoint, 1),
    },
    replay: {
      ...replay,
      hasGameCrystal: true,
      actors: replay.actors.map((a) => (a === old ? { ...a, pos } : a)),
    },
  };
};

/** Puts the crystal the game told about into a newer reading of the log. */
export const withCrystalOf = (next: Details, before: Details): Details => {
  const { replay, timeline } = next;
  const old = before.timeline;
  const from = before.replay;
  const crystal = from?.actors.find((a) => a.kind === 'crystal');
  if (!replay || !timeline || !old || !from || !crystal) return next;
  const late = from.t0 - replay.t0;
  const pos = crystal.pos.map((v, i) => (i % 5 ? v : Math.max(0, v + late)));
  const { crystalPosition, teamProgress, teamMidProgress } = old;
  return {
    ...next,
    timeline: { ...timeline, crystalPosition, teamProgress, teamMidProgress },
    replay: {
      ...replay,
      hasGameCrystal: true,
      actors: replay.actors.map((a) =>
        a.kind === 'crystal' ? { ...a, pos } : a,
      ),
    },
  };
};

/** The PC's clock can be minutes off from the log's. */
const MAX_APART_MS = 3_600_000;
const MAX_APART_S = 3;
/** Someone can leave before the end. */
const SAME_PLAYERS = 8;
/** The log's damage is at most a few percent off. */
const MAX_OFF = 0.1;

/** The same ten can play again right away, so the damage has to fit too. */
export const resultsOf = (
  {
    start,
    end,
    players,
    stats,
  }: Pick<LogMatch, 'start' | 'end' | 'players' | 'stats'>,
  all: GameResults[],
) => {
  const damage = new Map(
    players.map(({ id, name }) => [name, stats[id]?.scores?.damageDealt ?? 0]),
  );
  const fits = (results: GameResults) => {
    const known = results.players.filter(({ name }) => damage.has(name));
    const total = known.reduce((sum, p) => sum + p.damageDealt, 0);
    const off = known.reduce(
      (sum, p) => sum + Math.abs(p.damageDealt - (damage.get(p.name) ?? 0)),
      0,
    );
    return (
      known.length >= Math.min(SAME_PLAYERS, results.players.length) &&
      off <= total * MAX_OFF
    );
  };
  return all.find(
    (results) =>
      Math.abs(results.seen - end) < MAX_APART_MS &&
      Math.abs(results.duration - (end - start) / 1000) < MAX_APART_S &&
      fits(results),
  );
};
