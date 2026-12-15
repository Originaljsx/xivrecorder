/**
 * Match filtering and aggregate statistics for the CC Stats tracker.
 * Ported from PvpStats' CrystallineConflictStatsManager / list classes.
 */
import { PvpStatsMatch, PvpStatsPlayer, PvpStatsTeam } from 'main/types';
import {
  JOBS,
  SubRole,
  TeamName,
  getJob,
  getLocalPlayer,
  matchResult,
  playerAlias,
  timeSpan,
  totalCredit,
} from './ccData';
import { DeathAgg, LogDeathMap, addDeath, newDeathAgg } from './ccLogDeaths';
import {
  LogShieldMap,
  ShieldAgg,
  addShields,
  newShieldAgg,
} from './ccLogShields';

/* ------------------------------------------------------------------ */
/* Filters                                                             */
/* ------------------------------------------------------------------ */

export const QUEUES = ['Casual', 'Ranked', 'Custom', 'Unknown'] as const;
export const TIME_RANGES = [
  'Past 24 hours',
  'Past 7 days',
  'This month',
  'Last month',
  'This year',
  'Last year',
  'All-time',
] as const;
export const RESULTS = ['Any', 'Win', 'Loss', 'Other'] as const;
export const SIDES = ['Any Side', 'Teammate', 'Opponent'] as const;
export const DURATIONS = ['Any', 'Less than', 'Greater than'] as const;

export type CCFilters = {
  queues: Record<string, boolean>;
  arena: string;
  time: (typeof TIME_RANGES)[number];
  currentPlayerOnly: boolean;
  localJob: string;
  otherPlayer: string;
  otherSide: (typeof SIDES)[number];
  otherJob: string;
  result: (typeof RESULTS)[number];
  duration: (typeof DURATIONS)[number];
  durationValue: string;
  favoritesOnly: boolean;
  tags: string;
  recordedOnly: boolean;
};

export const DEFAULT_FILTERS: CCFilters = {
  queues: { Casual: true, Ranked: true, Custom: true, Unknown: true },
  arena: 'All',
  time: 'All-time',
  currentPlayerOnly: false,
  localJob: 'All Jobs',
  otherPlayer: '',
  otherSide: 'Any Side',
  otherJob: 'Any Job',
  result: 'Any',
  duration: 'Any',
  durationValue: '',
  favoritesOnly: false,
  tags: '',
  recordedOnly: false,
};

export const ROLE_OPTIONS: SubRole[] = [
  'TANK',
  'HEALER',
  'MELEE',
  'RANGED',
  'CASTER',
];

const matchTime = (m: PvpStatsMatch) => m.dutyStart ?? m.matchStart ?? 0;

const timeWindow = (range: CCFilters['time']): [number, number] => {
  const now = new Date();
  const y = now.getFullYear();
  const mo = now.getMonth();
  switch (range) {
    case 'Past 24 hours':
      return [Date.now() - 86_400_000, Infinity];
    case 'Past 7 days':
      return [Date.now() - 7 * 86_400_000, Infinity];
    case 'This month':
      return [new Date(y, mo, 1).getTime(), Infinity];
    case 'Last month':
      return [new Date(y, mo - 1, 1).getTime(), new Date(y, mo, 1).getTime()];
    case 'This year':
      return [new Date(y, 0, 1).getTime(), Infinity];
    case 'Last year':
      return [new Date(y - 1, 0, 1).getTime(), new Date(y, 0, 1).getTime()];
    default:
      return [-Infinity, Infinity];
  }
};

const parseDuration = (s: string) => {
  const parts = s.trim().split(':').map(Number);
  if (parts.some((p) => Number.isNaN(p))) return undefined;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return undefined;
};

export const filterMatches = (
  matches: PvpStatsMatch[],
  f: CCFilters,
  opts: { currentPlayer?: string; recordedIds?: Set<string> } = {},
) => {
  const [from, to] = timeWindow(f.time);
  const dur = parseDuration(f.durationValue);
  const tagList = f.tags
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  return matches.filter((m) => {
    const q =
      m.matchType && QUEUES.includes(m.matchType as never)
        ? m.matchType
        : 'Unknown';
    if (!f.queues[q]) return false;
    if (f.arena !== 'All' && m.arena !== f.arena) return false;
    const t = matchTime(m);
    if (t < from || t >= to) return false;
    if (
      f.currentPlayerOnly &&
      opts.currentPlayer &&
      m.localPlayer !== opts.currentPlayer
    ) {
      return false;
    }

    if (f.localJob !== 'All Jobs') {
      const lp = getLocalPlayer(m);
      if (!lp) return false;
      const job = getJob(lp.job);
      if (ROLE_OPTIONS.includes(f.localJob as SubRole)) {
        if (job?.subRole !== f.localJob) return false;
      } else if (job?.abbr !== f.localJob) return false;
    }

    if (
      f.otherPlayer.trim() ||
      f.otherJob !== 'Any Job' ||
      f.otherSide !== 'Any Side'
    ) {
      const needle = f.otherPlayer.trim().toLowerCase();
      const ok = (['Astra', 'Umbra'] as TeamName[]).some((tn) => {
        if (f.otherSide === 'Teammate' && tn !== m.localTeam) return false;
        if (f.otherSide === 'Opponent' && tn === m.localTeam) return false;
        return (m.teams[tn]?.players ?? []).some((p) => {
          if (f.otherJob !== 'Any Job' && p.job !== f.otherJob) return false;
          return playerAlias(p).toLowerCase().includes(needle);
        });
      });
      if (!ok) return false;
    }

    const r = matchResult(m);
    if (f.result === 'Win' && r !== 'WIN') return false;
    if (f.result === 'Loss' && r !== 'LOSS') return false;
    if (f.result === 'Other' && r !== 'OTHER') return false;

    if (f.duration !== 'Any' && dur !== undefined) {
      const d = m.duration ?? 0;
      if (f.duration === 'Less than' && !(d < dur)) return false;
      if (f.duration === 'Greater than' && !(d > dur)) return false;
    }

    if (f.favoritesOnly && !m.isBookmarked) return false;
    if (tagList.length) {
      const mt = (m.tags ?? '').split(',').map((t) => t.trim().toLowerCase());
      if (!tagList.every((t) => mt.includes(t))) return false;
    }
    if (f.recordedOnly && opts.recordedIds && !opts.recordedIds.has(m.id)) {
      return false;
    }
    return true;
  });
};

/* ------------------------------------------------------------------ */
/* Aggregates                                                          */
/* ------------------------------------------------------------------ */

export type Agg = { matches: number; wins: number; losses: number };

const newAgg = (): Agg => ({ matches: 0, wins: 0, losses: 0 });

export const winRate = (a: Agg) => (a.matches ? a.wins / a.matches : NaN);
export const winDiff = (a: Agg) => a.wins - a.losses;

/** Increment from the local player's point of view. */
const addLocal = (a: Agg, m: PvpStatsMatch) => {
  a.matches += 1;
  const r = matchResult(m);
  if (r === 'WIN') a.wins += 1;
  else if (r === 'LOSS') a.losses += 1;
};

/** Increment from a given team's point of view. */
const addTeam = (a: Agg, m: PvpStatsMatch, team: TeamName) => {
  a.matches += 1;
  if (m.winner === team) a.wins += 1;
  else if (m.winner && m.winner !== 'Unknown') a.losses += 1;
};

export type Board = {
  kills: number;
  deaths: number;
  assists: number;
  damageDealt: number;
  damageTaken: number;
  hpRestored: number;
  timeOnCrystal: number;
  killsAndAssists: number;
};

const newBoard = (): Board => ({
  kills: 0,
  deaths: 0,
  assists: 0,
  damageDealt: 0,
  damageTaken: 0,
  hpRestored: 0,
  timeOnCrystal: 0,
  killsAndAssists: 0,
});

const BOARD_KEYS: (keyof Board)[] = [
  'kills',
  'deaths',
  'assists',
  'damageDealt',
  'damageTaken',
  'hpRestored',
  'timeOnCrystal',
  'killsAndAssists',
];

const playerBoard = (p: PvpStatsPlayer | PvpStatsTeam): Board => ({
  kills: p.kills ?? 0,
  deaths: p.deaths ?? 0,
  assists: p.assists ?? 0,
  damageDealt: p.damageDealt ?? 0,
  damageTaken: p.damageTaken ?? 0,
  hpRestored: p.hpRestored ?? 0,
  timeOnCrystal: p.timeOnCrystal ?? 0,
  killsAndAssists: (p.kills ?? 0) + (p.assists ?? 0),
});

export const teamBoard = (t?: PvpStatsTeam): Board => {
  if (!t) return newBoard();
  const sum = newBoard();
  for (const p of t.players) {
    const b = playerBoard(p);
    BOARD_KEYS.forEach((k) => {
      sum[k] += b[k];
    });
  }
  // Prefer the scoreboard's own team totals where present.
  if (t.kills !== undefined) sum.kills = t.kills;
  if (t.deaths !== undefined) sum.deaths = t.deaths;
  if (t.assists !== undefined) sum.assists = t.assists;
  if (t.damageDealt !== undefined) sum.damageDealt = t.damageDealt;
  if (t.damageTaken !== undefined) sum.damageTaken = t.damageTaken;
  if (t.hpRestored !== undefined) sum.hpRestored = t.hpRestored;
  if (t.timeOnCrystal !== undefined) sum.timeOnCrystal = t.timeOnCrystal;
  sum.killsAndAssists = sum.kills + sum.assists;
  return sum;
};

const div = (a: number, b: number) => (b ? a / b : 0);

/** CCScoreboardTally derived metrics. */
export const derived = (b: Board, teamKills?: number) => ({
  kda: div(b.kills + b.assists, Math.max(b.deaths, 1)),
  damagePerKA: div(b.damageDealt, b.kills + b.assists),
  damagePerLife: div(b.damageDealt, b.deaths + 1),
  damageTakenPerLife: div(b.damageTaken, b.deaths + 1),
  hpRestoredPerLife: div(b.hpRestored, b.deaths + 1),
  killParticipation: teamKills ? div(b.kills + b.assists, teamKills) : 0,
});

export type StatBlock = {
  all: Agg;
  personal: Agg;
  teammate: Agg;
  opponent: Agg;
  total: Board;
  teamKills: number;
  perMatch: Board;
  perMin: Board;
  contrib: Board;
  statMatches: number;
  minutes: number;
  jobCounts: Record<string, number>;
  /** MP / Guard at knockout, over matches covered by an IINACT log. */
  deathLog: DeathAgg;
  /** Shields given / absorbed, over matches covered by an IINACT log. */
  shieldLog: ShieldAgg;
  favoredJob?: string;
  world?: string;
  name?: string;
};

type Builder = StatBlock & { contribs: Board[] };

const newBuilder = (): Builder => ({
  all: newAgg(),
  personal: newAgg(),
  teammate: newAgg(),
  opponent: newAgg(),
  total: newBoard(),
  teamKills: 0,
  perMatch: newBoard(),
  perMin: newBoard(),
  contrib: newBoard(),
  statMatches: 0,
  minutes: 0,
  jobCounts: {},
  deathLog: newDeathAgg(),
  shieldLog: newShieldAgg(),
  contribs: [],
});

const addPlayer = (
  s: Builder,
  m: PvpStatsMatch,
  team: TeamName,
  p: PvpStatsPlayer,
  logs?: LogDeathMap,
  shields?: LogShieldMap,
  withRecuperate = true,
) => {
  logs?.[m.id]?.forEach((d) => d.name === p.name && addDeath(s.deathLog, d));
  const sh = shields?.[m.id];
  if (sh) addShields(s.shieldLog, sh[p.name]);
  const isLocal = playerAlias(p) === m.localPlayer;
  const isTeammate = !isLocal && Boolean(m.localTeam) && team === m.localTeam;
  const isOpponent = !isLocal && Boolean(m.localTeam) && team !== m.localTeam;

  addTeam(s.all, m, team);
  if (isTeammate) addLocal(s.teammate, m);
  if (isOpponent) addLocal(s.opponent, m);
  s.jobCounts[p.job] = (s.jobCounts[p.job] ?? 0) + 1;
  s.minutes += (m.duration ?? 0) / 60;

  if (p.kills === undefined && p.damageDealt === undefined) return;
  const pb = playerBoard(p);
  const tb = teamBoard(m.teams[team]);
  if (!withRecuperate && sh) {
    // Only matches with a log can have Recuperate taken off.
    const off = (name: string) => sh[name]?.healedRecuperate ?? 0;
    pb.hpRestored = Math.max(0, pb.hpRestored - off(p.name));
    const teamOff = (m.teams[team]?.players ?? []).reduce(
      (sum, q) => sum + off(q.name),
      0,
    );
    tb.hpRestored = Math.max(0, tb.hpRestored - teamOff);
  }
  BOARD_KEYS.forEach((k) => {
    s.total[k] += pb[k];
  });
  s.teamKills += tb.kills;
  s.statMatches += 1;
  const c = newBoard();
  BOARD_KEYS.forEach((k) => {
    c[k] = div(pb[k], tb[k]);
  });
  s.contribs.push(c);
};

const finish = (s: Builder): StatBlock => {
  s.personal = {
    matches: s.teammate.matches + s.opponent.matches,
    wins: s.teammate.wins + s.opponent.wins,
    losses: s.teammate.losses + s.opponent.losses,
  };
  BOARD_KEYS.forEach((k) => {
    s.perMatch[k] = div(s.total[k], s.statMatches);
    s.perMin[k] = div(s.total[k], s.minutes);
    const sorted = s.contribs.map((c) => c[k]).sort((a, b) => a - b);
    s.contrib[k] = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  });
  const fav = Object.entries(s.jobCounts).sort((a, b) => b[1] - a[1])[0];
  s.favoredJob = fav?.[0];
  const { contribs, ...rest } = s;
  return rest;
};

export type StatSources = {
  local: boolean;
  teammates: boolean;
  opponents: boolean;
};

const sourceOk = (
  m: PvpStatsMatch,
  team: TeamName,
  p: PvpStatsPlayer,
  src: StatSources,
) => {
  const isLocal = playerAlias(p) === m.localPlayer;
  if (isLocal) return src.local;
  if (team === m.localTeam) return src.teammates;
  return src.opponents;
};

/** CC Jobs tab. */
export const computeJobStats = (
  matches: PvpStatsMatch[],
  src: StatSources,
  logs?: LogDeathMap,
  shields?: LogShieldMap,
  withRecuperate = true,
) => {
  const map = new Map<string, Builder>(JOBS.map((j) => [j.abbr, newBuilder()]));
  for (const m of matches) {
    (['Astra', 'Umbra'] as TeamName[]).forEach((tn) => {
      for (const p of m.teams[tn]?.players ?? []) {
        if (!sourceOk(m, tn, p, src)) continue;
        const b = map.get(p.job);
        if (b) addPlayer(b, m, tn, p, logs, shields, withRecuperate);
      }
    });
  }
  return JOBS.map((j) => ({ job: j.abbr, ...finish(map.get(j.abbr)!) }));
};

/** CC Players tab. */
export const computePlayerStats = (
  matches: PvpStatsMatch[],
  src: StatSources,
  logs?: LogDeathMap,
  shields?: LogShieldMap,
  withRecuperate = true,
) => {
  const map = new Map<string, Builder>();
  for (const m of matches) {
    (['Astra', 'Umbra'] as TeamName[]).forEach((tn) => {
      for (const p of m.teams[tn]?.players ?? []) {
        if (!sourceOk(m, tn, p, src)) continue;
        const key = playerAlias(p);
        let b = map.get(key);
        if (!b) {
          b = newBuilder();
          b.name = p.name;
          b.world = p.world;
          map.set(key, b);
        }
        addPlayer(b, m, tn, p, logs, shields, withRecuperate);
      }
    });
  }
  return [...map.entries()].map(([alias, b]) => ({ alias, ...finish(b) }));
};

/* ------------------------------------------------------------------ */
/* Summary                                                             */
/* ------------------------------------------------------------------ */

export type SimpleAgg = Agg & { job?: string; name?: string; world?: string };

export const computeSummary = (matches: PvpStatsMatch[]) => {
  const all = newAgg();
  let other = 0;
  let durTotal = 0;
  let durCount = 0;
  const localJobs = new Map<string, Agg>();
  const arenas = new Map<string, Agg>();
  const teammateJobs = new Map<string, Agg>();
  const opponentJobs = new Map<string, Agg>();
  const teammates = new Map<
    string,
    SimpleAgg & { jobs: Record<string, number> }
  >();
  const opponents = new Map<
    string,
    SimpleAgg & { jobs: Record<string, number> }
  >();
  const local = newBuilder();

  const bump = <K>(map: Map<K, Agg>, k: K, m: PvpStatsMatch) => {
    if (!map.has(k)) map.set(k, newAgg());
    addLocal(map.get(k)!, m);
  };
  const bumpPlayer = (
    map: Map<string, SimpleAgg & { jobs: Record<string, number> }>,
    p: PvpStatsPlayer,
    m: PvpStatsMatch,
  ) => {
    const k = playerAlias(p);
    if (!map.has(k))
      map.set(k, { ...newAgg(), name: p.name, world: p.world, jobs: {} });
    const a = map.get(k)!;
    addLocal(a, m);
    a.jobs[p.job] = (a.jobs[p.job] ?? 0) + 1;
  };

  for (const m of matches) {
    addLocal(all, m);
    if (matchResult(m) === 'OTHER') other += 1;
    if (m.duration) {
      durTotal += m.duration;
      durCount += 1;
    }
    const lp = getLocalPlayer(m);
    if (lp && m.localTeam) {
      bump(localJobs, lp.job, m);
      addPlayer(local, m, m.localTeam, lp);
    }
    if (m.arena) bump(arenas, m.arena, m);
    (['Astra', 'Umbra'] as TeamName[]).forEach((tn) => {
      for (const p of m.teams[tn]?.players ?? []) {
        if (playerAlias(p) === m.localPlayer || !m.localTeam) continue;
        if (tn === m.localTeam) {
          bump(teammateJobs, p.job, m);
          bumpPlayer(teammates, p, m);
        } else {
          bump(opponentJobs, p.job, m);
          bumpPlayer(opponents, p, m);
        }
      }
    });
  }

  const byMatches = <T extends Agg>(a: [string, T], b: [string, T]) =>
    b[1].matches - a[1].matches || winDiff(b[1]) - winDiff(a[1]);
  const topPlayers = (map: typeof teammates) =>
    [...map.entries()]
      .map(([alias, a]) => ({
        alias,
        ...a,
        job: Object.entries(a.jobs).sort((x, y) => y[1] - x[1])[0]?.[0],
      }))
      .sort((a, b) => b.matches - a.matches || winDiff(b) - winDiff(a))
      .slice(0, 5);

  const localStats = finish(local);
  return {
    all,
    other,
    averageDuration: durCount ? durTotal / durCount : 0,
    localJobs: [...localJobs.entries()].sort(byMatches),
    arenas: [...arenas.entries()].sort(byMatches),
    teammateJobs: [...teammateJobs.entries()].sort(byMatches),
    opponentJobs: [...opponentJobs.entries()].sort(byMatches),
    teammates: topPlayers(teammates),
    opponents: topPlayers(opponents),
    local: localStats,
    localDerived: derived(localStats.total, localStats.teamKills),
  };
};

/* ------------------------------------------------------------------ */
/* Records                                                             */
/* ------------------------------------------------------------------ */

export type RecordGroup = { match: PvpStatsMatch; items: [string, string][] };

const winnerProgress = (m: PvpStatsMatch) =>
  m.winner === 'Astra' || m.winner === 'Umbra'
    ? (m.teams[m.winner]?.progress ?? 0)
    : 0;
const loserProgress = (m: PvpStatsMatch) => {
  if (m.winner !== 'Astra' && m.winner !== 'Umbra') return 0;
  const loser = m.winner === 'Astra' ? 'Umbra' : 'Astra';
  return m.teams[loser]?.progress ?? 0;
};

/** CrystallineConflictRecords superlatives, grouped per match. */
export const computeRecords = (matches: PvpStatsMatch[]): RecordGroup[] => {
  const ordered = [...matches].sort((a, b) => matchTime(a) - matchTime(b));
  type Rec = { m?: PvpStatsMatch; v: number };
  const best = (rec: Rec, m: PvpStatsMatch, v: number, invert = false) => {
    const better =
      rec.m === undefined ||
      (!invert &&
        (v > rec.v ||
          (v === rec.v && (m.duration ?? 0) < (rec.m.duration ?? 0)))) ||
      (invert &&
        (v < rec.v ||
          (v === rec.v && (m.duration ?? 0) > (rec.m.duration ?? 0))));
    if (better) {
      rec.m = m;
      rec.v = v;
    }
  };
  const mk = (): Rec => ({ v: 0 });
  const R = {
    winStreak: mk(),
    lossStreak: mk(),
    longest: mk(),
    shortest: mk(),
    highLoser: mk(),
    lowWinner: mk(),
    highKillAdv: mk(),
    lowKillAdv: mk(),
    kills: mk(),
    deaths: mk(),
    assists: mk(),
    dealt: mk(),
    taken: mk(),
    healed: mk(),
    crystal: mk(),
    killsMin: mk(),
    deathsMin: mk(),
    assistsMin: mk(),
    dealtMin: mk(),
    takenMin: mk(),
    healedMin: mk(),
    crystalMin: mk(),
  };
  let ws = 0;
  let ls = 0;
  for (const m of ordered) {
    const r = matchResult(m);
    ws = r === 'WIN' ? ws + 1 : 0;
    ls = r === 'LOSS' ? ls + 1 : 0;
    if (r === 'WIN' && ws > R.winStreak.v)
      Object.assign(R.winStreak, { m, v: ws });
    if (r === 'LOSS' && ls > R.lossStreak.v)
      Object.assign(R.lossStreak, { m, v: ls });
    if (m.duration !== undefined) {
      best(R.longest, m, m.duration);
      best(R.shortest, m, m.duration, true);
    }
    best(R.highLoser, m, loserProgress(m));
    if (m.winner === 'Astra' || m.winner === 'Umbra')
      best(R.lowWinner, m, winnerProgress(m), true);

    const lp = getLocalPlayer(m);
    if (!lp || !m.localTeam || !m.duration || lp.kills === undefined) continue;
    const enemy: TeamName = m.localTeam === 'Astra' ? 'Umbra' : 'Astra';
    const adv =
      teamBoard(m.teams[m.localTeam]).kills - teamBoard(m.teams[enemy]).kills;
    best(R.highKillAdv, m, adv);
    best(R.lowKillAdv, m, adv, true);
    const b = playerBoard(lp);
    const mins = m.duration / 60;
    best(R.kills, m, b.kills);
    best(R.deaths, m, b.deaths);
    best(R.assists, m, b.assists);
    best(R.dealt, m, b.damageDealt);
    best(R.taken, m, b.damageTaken);
    best(R.healed, m, b.hpRestored);
    best(R.crystal, m, b.timeOnCrystal);
    best(R.killsMin, m, b.kills / mins);
    best(R.deathsMin, m, b.deaths / mins);
    best(R.assistsMin, m, b.assists / mins);
    best(R.dealtMin, m, b.damageDealt / mins);
    best(R.takenMin, m, b.damageTaken / mins);
    best(R.healedMin, m, b.hpRestored / mins);
    best(R.crystalMin, m, b.timeOnCrystal / mins);
  }

  const list: [Rec, string, (v: number) => string][] = [
    [R.winStreak, 'Longest win streak', String],
    [R.lossStreak, 'Longest loss streak', String],
    [R.longest, 'Longest match', timeSpan],
    [R.shortest, 'Shortest match', timeSpan],
    [
      R.highLoser,
      'Highest loser progress',
      (v) => String(Math.round(v * 10) / 10),
    ],
    [
      R.lowWinner,
      'Lowest winner progress',
      (v) => String(Math.round(v * 10) / 10),
    ],
    [R.highKillAdv, 'Highest team kill advantage', String],
    [R.lowKillAdv, 'Lowest team kill advantage', String],
    [R.kills, 'Most kills', String],
    [R.deaths, 'Most deaths', String],
    [R.assists, 'Most assists', String],
    [R.dealt, 'Most damage dealt', String],
    [R.taken, 'Most damage taken', String],
    [R.healed, 'Most HP restored', String],
    [R.crystal, 'Longest time on crystal', timeSpan],
    [R.killsMin, 'Most kills per min', (v) => v.toFixed(2)],
    [R.deathsMin, 'Most deaths per min', (v) => v.toFixed(2)],
    [R.assistsMin, 'Most assists per min', (v) => v.toFixed(2)],
    [R.dealtMin, 'Most damage dealt per min', (v) => v.toFixed(0)],
    [R.takenMin, 'Most damage taken per min', (v) => v.toFixed(0)],
    [R.healedMin, 'Most HP restored per min', (v) => v.toFixed(0)],
    [R.crystalMin, 'Longest time on crystal per min', timeSpan],
  ];

  const groups: RecordGroup[] = [];
  for (const [rec, label, fmt] of list) {
    if (!rec.m) continue;
    let g = groups.find((x) => x.match === rec.m);
    if (!g) {
      g = { match: rec.m, items: [] };
      groups.push(g);
    }
    g.items.push([label, fmt(rec.v)]);
  }
  return groups;
};

/* ------------------------------------------------------------------ */
/* Credit graph                                                        */
/* ------------------------------------------------------------------ */

export type CreditSeg = {
  start: number;
  end: number;
  before: number;
  after: number;
  match: PvpStatsMatch;
};

export const computeCredit = (matches: PvpStatsMatch[]): CreditSeg[] =>
  [...matches]
    .filter((m) => m.matchType === 'Ranked' && m.rankBefore && m.rankAfter)
    .sort((a, b) => matchTime(a) - matchTime(b))
    .map((m) => ({
      start: matchTime(m),
      end: m.matchEnd ?? matchTime(m) + (m.duration ?? 0) * 1000,
      before: totalCredit(m.rankBefore) ?? 0,
      after: totalCredit(m.rankAfter) ?? 0,
      match: m,
    }));
