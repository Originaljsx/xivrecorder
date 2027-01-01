import { pickupsAt, type LogMatch } from 'pvp-log';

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
