/** Turns what the log and the results screen say into a match. */
import {
  JOBS,
  WORLDS,
  crystalProgress,
  isCrystalTracked,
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
  TeamName,
} from '../types';
import type { GameRank, GameResults } from './results';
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
  const other = local?.team === 'Astra' ? 'Umbra' : 'Astra';
  const [astra, umbra] = results.progress;
  const winner = () => {
    if (!local) return results.result === 1 ? 'Astra' : 'Umbra';
    return results.result === 1 ? local.team : other;
  };
  const type = DUTIES[results.duty ?? 0]?.type;
  return {
    ...(type && { matchType: type }),
    duration: results.duration,
    winner: results.result ? winner() : 'Unknown',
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

const teamOf = (all: MatchPlayer[], team: TeamName, progress: number) => {
  const players = all.filter((p) => p.team === team);
  const sums = Object.fromEntries(
    SUMS.map((key) => [key, players.reduce((n, p) => n + (p[key] ?? 0), 0)]),
  );
  return {
    progress,
    players,
    ...sums,
  };
};

/** Without overtime a match is this long, give or take. */
const TIME_MS = 300_500;
/** Progress closer than this is a guess, in percent. */
const DRAW = 0.15;
/** How far the crystal can be from a team's best when it just got there. */
const AT_BEST = 2;
const CHECKPOINT = 50;
const AT_CHECKPOINT = 0.3;
const WELL_PAST = 3;
/** How far progress can be off, with and without OverlayPlugin. */
const OFF = { tracked: 0.6, workedOut: 5 };

/**
 * In overtime the team behind wins by passing the other one, and the match
 * ends right there. Progress is then too close to compare.
 */
const passedIn = (points: { t: number; p: number }[], off: number) => {
  const last = points.at(-1)?.p ?? 0;
  const side = Math.sign(last);
  const best = (sign: number) =>
    points.reduce((most, { p }) => Math.max(most, p * sign), 0);
  const isAtBest = Math.abs(last) >= best(side) - AT_BEST;
  if (!side || !isAtBest || best(-side) - best(side) > off) return undefined;
  // It's still at the checkpoint the other team is well past.
  const isHeld = Math.abs(best(side) - CHECKPOINT) < AT_CHECKPOINT;
  if (isHeld && best(-side) > CHECKPOINT + WELL_PAST) return undefined;
  return side > 0 ? 'Astra' : 'Umbra';
};

const winnerOf = (
  points: { t: number; p: number }[],
  { replay, start, end }: LogMatch,
): Match['winner'] => {
  const { crystalKnown, t0 = 0 } = replay ?? {};
  const off = crystalKnown ? OFF.workedOut : OFF.tracked;
  const passed = end - start > TIME_MS ? passedIn(points, off) : undefined;
  if (passed) return passed;
  const times = crystalKnown && new Set(crystalKnown.map((t) => t + t0));
  const known = times ? points.filter(({ t }) => times.has(t)) : points;
  const [astra, umbra] = [1, -1].map((sign) =>
    known.reduce((best, { p }) => Math.max(best, p * sign), 0),
  );
  const lead = (astra ?? 0) - (umbra ?? 0);
  if (Math.abs(lead) < DRAW) return 'Unknown';
  return lead > 0 ? 'Astra' : 'Umbra';
};

/** Close to what the results screen says, but not the same. */
const fromLog = (
  log: LogMatch,
): Partial<Match> & Pick<Match, 'teams' | 'winner'> => {
  const { arena, replay, players: all, stats, start, end } = log;
  const isTracked = replay !== null && isCrystalTracked(replay);
  const points = isTracked
    ? crystalProgress(arena, replay).filter(({ t }) => t <= end)
    : [];
  const furthest = (sign: 1 | -1) =>
    points.reduce((best, { p }) => Math.max(best, p * sign), 0);
  const [astra, umbra] = [furthest(1), furthest(-1)];
  const times = isTracked ? timeOnCrystal(replay) : undefined;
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
    winner: winnerOf(points, log),
    teams: {
      Astra: teamOf(players, 'Astra', astra),
      Umbra: teamOf(players, 'Umbra', umbra),
    },
  };
};

/**
 * Going up reads the logs again. Scores from the results screen stay, and their
 * matches only get the new replay and details.
 */
export const READER_VERSION = 5;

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

export const packDetails = (log: LogMatch) => {
  const { players, stats, deaths, keyActions, replay } = log;
  return pack({
    timeline: buildTimeline(log),
    log: { players, stats, deaths, keyActions },
    replay,
  });
};
