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

/** Close to what the results screen says, but not the same. */
const fromLog = ({
  arena,
  replay,
  players: all,
  stats,
  start,
  end,
}: LogMatch): Partial<Match> & Pick<Match, 'teams' | 'winner'> => {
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
  const leader = astra > umbra ? 'Astra' : 'Umbra';
  return {
    estimated: true,
    duration: Math.round((end - start) / 1000),
    winner: Math.abs(astra - umbra) < 0.15 ? 'Unknown' : leader,
    teams: {
      Astra: teamOf(players, 'Astra', astra),
      Umbra: teamOf(players, 'Umbra', umbra),
    },
  };
};

/** Going up reads the logs again, for matches with estimated scores. */
export const READER_VERSION = 3;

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
    isOvertime: log.end - log.start > 300_500,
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
export const packDetails = async (log: LogMatch) => {
  const { players, stats, deaths, keyActions, replay } = log;
  const details: Details = {
    timeline: buildTimeline(log),
    log: { players, stats, deaths, keyActions },
    replay,
  };
  const json = new Blob([JSON.stringify(details)]).stream();
  const packed = json.pipeThrough(new CompressionStream('gzip'));
  return new Response(packed).arrayBuffer();
};
