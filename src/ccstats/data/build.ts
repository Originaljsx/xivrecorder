/** Turns what the log and the results screen say into a match. */
import {
  JOBS,
  WORLDS,
  crystalProgress,
  isCrystalTracked,
  REPLAY_VERSION,
  withoutCrystal,
  timeOnCrystal,
  DUTIES,
  type LogMatch,
} from 'pvp-log';
import type {
  Match,
  MatchPlayer,
  MatchTimeline,
  Rank,
  Replay,
  Team,
  TeamName,
} from '../types';
import {
  resultsOf,
  withCrystal,
  withKits,
  type GameCrystal,
  type GameKit,
  type GameRank,
  type GameResults,
} from './results';
import { buildTimeline } from './timeline';

export const TIERS = [
  'None',
  'Bronze',
  'Silver',
  'Gold',
  'Platinum',
  'Diamond',
  'Crystal',
  'Omega',
  'Ultima',
];

const TEAM_NAMES = ['Astra', 'Umbra'] as const;

const other = (team: TeamName) => (team === 'Astra' ? 'Umbra' : 'Astra');

const rankOf = ({ tier, ...rank }: GameRank): Rank => ({
  tier: TIERS[tier] ?? 'None',
  ...rank,
});

export const jobOf = (id: number) => JOBS[id]?.abbr ?? '';

const fromResults = (
  results: GameResults,
  localName: string | undefined,
): Partial<Match> & Pick<Match, 'teams' | 'winner'> => {
  const players = results.players.map(
    (p): MatchPlayer => ({
      name: p.name,
      world: WORLDS[p.world] ?? '',
      job: jobOf(p.job),
      jobId: p.job,
      team: TEAM_NAMES[p.team] ?? 'Astra',
      rankTier: TIERS[p.tier] ?? 'None',
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      damageDealt: p.damageDealt,
      damageTaken: p.damageTaken,
      hpRestored: p.hpRestored,
      timeOnCrystal: p.timeOnCrystal,
    }),
  );
  const local = players.find((p) => p.name === localName);
  const [astra, umbra] = results.progress;
  const hasWon = results.result === 1;
  const winner = () => {
    if (local && results.result) return hasWon ? local.team : other(local.team);
    if (astra !== umbra) return astra > umbra ? 'Astra' : 'Umbra';
    // For spectators it's 1 if Astra won.
    if (!localName || !results.result) return 'Unknown';
    return hasWon ? 'Astra' : 'Umbra';
  };
  const type = DUTIES[results.duty ?? 0]?.type;
  return {
    ...(type && { matchType: type }),
    duration: results.duration,
    winner: winner(),
    teams: {
      Astra: teamOf(players, 'Astra', astra / 10),
      Umbra: teamOf(players, 'Umbra', umbra / 10),
    },
    ...(results.after.tier && {
      rankBefore: rankOf(results.before),
      rankAfter: rankOf(results.after),
    }),
  };
};

const SUMS = [
  'kills',
  'deaths',
  'assists',
  'damageDealt',
  'damageTaken',
  'hpRestored',
  'timeOnCrystal',
] as const;

const teamOf = (
  all: MatchPlayer[],
  team: TeamName,
  progress: number | undefined,
) => {
  const players = all.filter((p) => p.team === team);
  const hasTime = players.some((p) => p.timeOnCrystal !== undefined);
  const sums = Object.fromEntries(
    SUMS.filter((key) => key !== 'timeOnCrystal' || hasTime).map((key) => [
      key,
      players.reduce((n, p) => n + (p[key] ?? 0), 0),
    ]),
  );
  return {
    ...(progress !== undefined && { progress }),
    players,
    ...sums,
  };
};

/** Without overtime a match is this long, give or take. */
const TIME_MS = 300_500;
/** It ends then, whoever is ahead. */
const LIMIT_MS = 899_000;
/** Before this it only ends at a goal, or because players left. */
const EARLIEST_MS = 299_000;
const AT_GOAL = 99.5;
/** In percent. The crystal's place in the log is this exact. */
const TIE = 0.05;
/** The game can take this long to say where a moving crystal is. */
const STEP_MS = 1300;
const STEP = 3;

/** How far the teams got. Undefined if the log doesn't have the crystal. */
const progressOf = ({ arena, replay, progress, end }: LogMatch) => {
  if (!replay || !isCrystalTracked(replay)) return undefined;
  const points = crystalProgress(arena, replay);
  const stepsOf = (team: TeamName) =>
    progress?.furthest[team] ??
    points.map(({ t, p }) => ({ t, p: team === 'Astra' ? p : -p }));
  const of = (team: TeamName) => {
    const steps = stepsOf(team);
    const best = steps.reduce((most, { p }) => Math.max(most, p), 0);
    return { best, since: steps.find(({ p }) => p >= best - TIE)?.t ?? end };
  };
  const [before, last] = points.slice(-2);
  const isMoving =
    last !== undefined && last.t <= end && last.t > end - STEP_MS;
  return {
    Astra: of('Astra'),
    Umbra: of('Umbra'),
    /** Where it may be going, if the log stops while it moves. */
    going: !progress && isMoving ? { from: before?.p ?? 0, to: last.p } : null,
  };
};
type Progress = NonNullable<ReturnType<typeof progressOf>>;

const leaderOf = ({ Astra, Umbra, going }: Progress, length: number) => {
  const lead = Astra.best - Umbra.best;
  if (Math.abs(lead) <= TIE) {
    if (length > LIMIT_MS || Astra.since === Umbra.since) return 'Unknown';
    // Whoever got there first wins.
    return Astra.since < Umbra.since ? 'Astra' : 'Umbra';
  }
  const leader = lead > 0 ? 'Astra' : 'Umbra';
  const sign = lead > 0 ? 1 : -1;
  // The other team may have passed after the last line.
  const ahead = Math.max(Astra.best, Umbra.best);
  const isClose =
    going &&
    (going.to - going.from) * sign < 0 &&
    ahead + going.to * sign < STEP;
  return isClose ? 'Unknown' : leader;
};

/** Only if the log proves it. */
const winnerOf = (
  { won, goal, players, localPlayer, start, end }: LogMatch,
  progress: Progress | undefined,
): Match['winner'] => {
  const local = players.find(({ id }) => id === localPlayer);
  if (local && won !== undefined) return won ? local.team : other(local.team);
  if (goal) return goal;
  if (!progress) return 'Unknown';
  const furthest = Math.max(progress.Astra.best, progress.Umbra.best);
  if (end - start < EARLIEST_MS && furthest < AT_GOAL) return 'Unknown';
  return leaderOf(progress, end - start);
};

/** Close to what the results screen says, but not the same. */
const fromLog = (
  log: LogMatch,
): Partial<Match> & Pick<Match, 'teams' | 'winner'> => {
  const { replay, players: all, stats, start, end } = log;
  const known = progressOf(log);
  const winner = winnerOf(log, known);
  const progress = known && {
    Astra: known.Astra.best,
    Umbra: known.Umbra.best,
  };
  // The winner is ahead, also if it's too close to tell from the log.
  if (progress && winner !== 'Unknown')
    progress[winner] = Math.max(progress.Astra, progress.Umbra);
  const times = replay && progress ? timeOnCrystal(replay) : undefined;
  const players = all.map(({ id, name, worldId, job, team }): MatchPlayer => {
    const time = times?.get(id);
    return {
      name,
      world: WORLDS[worldId] ?? '',
      job: jobOf(job),
      jobId: job,
      team,
      ...stats[id]?.scores,
      ...(time !== undefined && { timeOnCrystal: time }),
    };
  });
  return {
    estimated: true,
    duration: Math.round((end - start) / 1000),
    winner,
    teams: {
      Astra: teamOf(players, 'Astra', progress?.Astra),
      Umbra: teamOf(players, 'Umbra', progress?.Umbra),
    },
  };
};

/**
 * Going up reads the logs again. Scores from the results screen stay, and their
 * matches only get the new replay and details.
 */
export const READER_VERSION = 6;
/** Older ones worked out the crystal and who won, which could be wrong. */
const PROVEN_SINCE = 6;

/** What the game said while the app was open. The log doesn't have all of it. */
export type Seen = {
  results: GameResults[];
  kits: GameKit[];
  crystals: GameCrystal[];
};

/** The match with what the game said about it. */
export const readMatch = async (read: LogMatch, seen: Seen) => {
  const log = withCrystal(withKits(read, seen.kits), seen.crystals);
  return {
    match: buildMatch(log, resultsOf(log, seen.results)),
    details: await packDetails(log),
  };
};

export const buildMatch = (log: LogMatch, results?: GameResults): Match => {
  const local = log.players.find((p) => p.id === log.localPlayer);
  return {
    id: String(log.start),
    dutyStart: log.entered,
    matchStart: log.start,
    matchEnd: log.end,
    arena: log.arena,
    territoryId: log.territory,
    readBy: READER_VERSION,
    matchType: log.type ?? (log.custom ? 'Custom' : 'Unknown'),
    isOvertime: log.end - log.start > TIME_MS,
    ...(local && {
      localPlayer: `${local.name} ${WORLDS[local.worldId] ?? ''}`,
      localTeam: local.team,
    }),
    ...(results ? fromResults(results, local?.name) : fromLog(log)),
  };
};

/** Until its log is read again, if that's still there. */
export const withoutGuesses = (match: Match): Match => {
  const { readBy = 0, estimated, teams } = match;
  if (!estimated || readBy >= PROVEN_SINCE) return match;
  const unknown = { progress: undefined, timeOnCrystal: undefined };
  const known = (team: Team | undefined) =>
    team && {
      ...team,
      ...unknown,
      players: team.players.map((p) => ({ ...p, timeOnCrystal: undefined })),
    };
  return {
    ...match,
    winner: 'Unknown',
    teams: { Astra: known(teams.Astra), Umbra: known(teams.Umbra) },
  };
};

/** The same for its replay and timeline. */
export const withoutOldCrystal = (details: Details): Details => {
  const { replay, timeline } = details;
  if (!replay || replay.v >= REPLAY_VERSION) return details;
  return {
    ...details,
    replay: withoutCrystal(replay),
    timeline: timeline && {
      ...timeline,
      crystalPosition: [],
      teamProgress: {},
      teamMidProgress: {},
    },
  };
};

/** What buildStats needs. */
export type LogPart = Pick<
  LogMatch,
  'players' | 'stats' | 'deaths' | 'keyActions'
>;

/** Kept in a file of its own, as it's big. */
export type Details = {
  timeline?: MatchTimeline;
  log?: LogPart;
  replay?: Replay | null;
};

/** Gzipped JSON. */
export const pack = (details: Details) => {
  const json = new Blob([JSON.stringify(details)]).stream();
  const packed = json.pipeThrough(new CompressionStream('gzip'));
  return new Response(packed).arrayBuffer();
};

const packDetails = (log: LogMatch) => {
  const { players, stats, deaths, keyActions, replay } = log;
  return pack({
    timeline: buildTimeline(log),
    log: { players, stats, deaths, keyActions },
    replay,
  });
};
