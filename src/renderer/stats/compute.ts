import type {
  PvpStatsMatch,
  PvpStatsPlayer,
  PvpStatsTeam,
  Scores,
  TeamName,
} from 'main/types';
import {
  addTotals,
  applyOptions,
  deathStats,
  NO_SHIELDS,
  NO_TOTALS,
  type LogOptions,
  type LogStats,
} from './log';
import {
  aliasOf,
  getJob,
  isLocal,
  jobOrder,
  localPlayer,
  matchPlayers,
  matchResult,
  matchTime,
  num,
  ROLES,
  teamPlayers,
  timeSpan,
  totalCredit,
} from './match';

export const QUEUES = ['Casual', 'Ranked', 'Custom', 'Unknown'] as const;
type Queue = (typeof QUEUES)[number];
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
  queues: Record<Queue, boolean>;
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

const DAY = 86_400_000;

const isIn = (range: CCFilters['time'], time: number) => {
  const now = new Date();
  const year = now.getFullYear();
  const month = (offset: number) =>
    new Date(year, now.getMonth() + offset).getTime();
  const january = (y: number) => new Date(y, 0).getTime();
  const [from, to = Infinity] = {
    'Past 24 hours': [Date.now() - DAY],
    'Past 7 days': [Date.now() - 7 * DAY],
    'This month': [month(0)],
    'Last month': [month(-1), month(0)],
    'This year': [january(year)],
    'Last year': [january(year - 1), january(year)],
    'All-time': [-Infinity],
  }[range];
  return time >= (from ?? 0) && time < to;
};

/** "m:ss" or seconds. */
const parseDuration = (text: string) => {
  const [first = 0, second] = text.trim().split(':').map(Number);
  return second === undefined ? first : first * 60 + second;
};

const splitTags = (tags = '') =>
  tags
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);

const queueOf = ({ matchType }: PvpStatsMatch) =>
  QUEUES.find((queue) => queue === matchType) ?? 'Unknown';

const hasLocalJob = (match: PvpStatsMatch, wanted: string) => {
  const job = getJob(localPlayer(match)?.job);
  return ROLES.some((role) => role === wanted)
    ? job?.role === wanted
    : job?.abbr === wanted;
};

const hasOtherPlayer = (match: PvpStatsMatch, f: CCFilters) => {
  const name = f.otherPlayer.trim().toLowerCase();
  if (!name && f.otherJob === 'Any Job' && f.otherSide === 'Any Side') {
    return true;
  }
  return matchPlayers(match).some(
    (p) =>
      aliasOf(p).toLowerCase().includes(name) &&
      (f.otherJob === 'Any Job' || p.job === f.otherJob) &&
      (f.otherSide === 'Any Side' ||
        (p.team === match.localTeam) === (f.otherSide === 'Teammate')),
  );
};

const hasDuration = ({ duration = 0 }: PvpStatsMatch, f: CCFilters) => {
  const wanted = parseDuration(f.durationValue);
  if (f.duration === 'Any' || Number.isNaN(wanted)) return true;
  return f.duration === 'Less than' ? duration < wanted : duration > wanted;
};

export const filterMatches = (
  matches: PvpStatsMatch[],
  f: CCFilters,
  {
    currentPlayer,
    isRecorded = () => true,
  }: {
    currentPlayer?: string | undefined;
    isRecorded?: (match: PvpStatsMatch) => boolean;
  } = {},
) => {
  const tags = splitTags(f.tags);
  return matches.filter(
    (m) =>
      f.queues[queueOf(m)] &&
      (f.arena === 'All' || m.arena === f.arena) &&
      isIn(f.time, matchTime(m)) &&
      (!f.currentPlayerOnly || m.localPlayer === currentPlayer) &&
      (f.localJob === 'All Jobs' || hasLocalJob(m, f.localJob)) &&
      hasOtherPlayer(m, f) &&
      (f.result === 'Any' || matchResult(m) === f.result.toUpperCase()) &&
      hasDuration(m, f) &&
      (!f.favoritesOnly || m.isBookmarked) &&
      tags.every((tag) => splitTags(m.tags).includes(tag)) &&
      (!f.recordedOnly || isRecorded(m)),
  );
};

export type Tally = { matches: number; wins: number; losses: number };

const tally = (results: ReturnType<typeof matchResult>[]): Tally => ({
  matches: results.length,
  wins: results.filter((r) => r === 'WIN').length,
  losses: results.filter((r) => r === 'LOSS').length,
});

export const winRate = (t: Tally) => t.wins / t.matches;
export const winDiff = (t: Tally) => t.wins - t.losses;

type Score =
  | 'kills'
  | 'deaths'
  | 'assists'
  | 'damageDealt'
  | 'damageTaken'
  | 'hpRestored'
  | 'timeOnCrystal';
export type Board = Record<Score | 'killsAndAssists', number>;
export type BoardKey = keyof Board;

const boardFrom = (score: (key: BoardKey) => number): Board => ({
  kills: score('kills'),
  deaths: score('deaths'),
  assists: score('assists'),
  damageDealt: score('damageDealt'),
  damageTaken: score('damageTaken'),
  hpRestored: score('hpRestored'),
  timeOnCrystal: score('timeOnCrystal'),
  killsAndAssists: score('killsAndAssists'),
});

const total = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);

export const boardOf = (scores: Scores) =>
  boardFrom((key) =>
    key === 'killsAndAssists'
      ? (scores.kills ?? 0) + (scores.assists ?? 0)
      : (scores[key] ?? 0),
  );

/** The scoreboard's own totals where it has them. */
export const teamBoard = (team?: PvpStatsTeam) => {
  const sum = (key: Score) =>
    team?.[key] ?? total((team?.players ?? []).map((p) => p[key] ?? 0));
  return boardFrom((key) =>
    key === 'killsAndAssists' ? sum('kills') + sum('assists') : sum(key),
  );
};

const div = (a: number, b: number) => (b ? a / b : 0);

export const derived = (b: Board, teamKills = 0) => ({
  damagePerKA: div(b.damageDealt, b.killsAndAssists),
  damagePerLife: div(b.damageDealt, b.deaths + 1),
  damageTakenPerLife: div(b.damageTaken, b.deaths + 1),
  hpRestoredPerLife: div(b.hpRestored, b.deaths + 1),
  kda: div(b.killsAndAssists, Math.max(b.deaths, 1)),
  killParticipation: div(b.killsAndAssists, teamKills),
});
export type DerivedKey = keyof ReturnType<typeof derived>;

export type Side = 'local' | 'teammate' | 'opponent';

/** A player in a match. */
type Appearance = { match: PvpStatsMatch; player: PvpStatsPlayer; side: Side };

const appearances = (matches: PvpStatsMatch[]): Appearance[] =>
  matches.flatMap((match) =>
    matchPlayers(match).map((player) => {
      const side = player.team === match.localTeam ? 'teammate' : 'opponent';
      return { match, player, side: isLocal(match, player) ? 'local' : side };
    }),
  );

const groupBy = <T>(items: T[], key: (item: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return [...groups];
};

const mostPlayedJob = (played: Appearance[]) =>
  groupBy(played, (a) => a.player.job).sort(
    ([, a], [, b]) => b.length - a.length,
  )[0]?.[0];

const localTally = (played: { match: PvpStatsMatch }[]) =>
  tally(played.map(({ match }) => matchResult(match)));

const middle = (numbers: number[]) =>
  numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0;

type LogSource = { logs: LogStats | undefined; options: LogOptions };
const NO_LOGS: LogSource = {
  logs: undefined,
  options: { guard: true, recuperate: true },
};

const statsOf = (played: Appearance[], { logs, options }: LogSource) => {
  const logOf = (match: PvpStatsMatch, name: string) => {
    const stats = logs?.[match.id];
    return (
      stats && applyOptions(stats.shields[name] ?? NO_SHIELDS, options).totals
    );
  };
  const boards = played
    .filter(({ player }) => player.kills !== undefined)
    .map(({ match, player }) => {
      const own = boardOf(player);
      const team = teamBoard(match.teams[player.team]);
      const excluded = (p: PvpStatsPlayer) =>
        logOf(match, p.name)?.hpExcluded ?? 0;
      own.hpRestored = Math.max(0, own.hpRestored - excluded(player));
      if (!options.recuperate) {
        const players = teamPlayers(match, player.team);
        team.hpRestored -= total(players.map(excluded));
      }
      return { own, team };
    });
  const sums = boardFrom((key) => total(boards.map(({ own }) => own[key])));
  const minutes = total(played.map(({ match }) => match.duration ?? 0)) / 60;
  const teamKills = total(boards.map(({ team }) => team.kills));
  const logTotals = played.flatMap(
    ({ match, player }) => logOf(match, player.name) ?? [],
  );
  const deaths = played.flatMap(({ match, player }) =>
    (logs?.[match.id]?.deaths ?? []).filter((d) => d.name === player.name),
  );
  return {
    all: tally(
      played.map(({ match, player }) => matchResult(match, player.team)),
    ),
    personal: localTally(played.filter((a) => a.side !== 'local')),
    teammate: localTally(played.filter((a) => a.side === 'teammate')),
    opponent: localTally(played.filter((a) => a.side === 'opponent')),
    boards: boards.length,
    total: sums,
    perMatch: boardFrom((key) => div(sums[key], boards.length)),
    perMin: boardFrom((key) => div(sums[key], minutes)),
    /** Median share of the team's total. */
    contrib: boardFrom((key) =>
      middle(boards.map(({ own, team }) => div(own[key], team[key]))),
    ),
    derived: derived(sums, teamKills),
    /** Only matches with a log. */
    logMatches: logTotals.length,
    log: logTotals.reduce(addTotals, NO_TOTALS),
    deathLog: deathStats(deaths),
  };
};

export type StatBlock = ReturnType<typeof statsOf>;

export type StatSources = Record<Side, boolean>;

const playedBy = (matches: PvpStatsMatch[], sources: StatSources) =>
  appearances(matches).filter(({ side }) => sources[side]);

export const computeJobStats = (
  matches: PvpStatsMatch[],
  sources: StatSources,
  logs = NO_LOGS,
) =>
  groupBy(playedBy(matches, sources), (a) => a.player.job)
    .sort(([a], [b]) => jobOrder(a) - jobOrder(b))
    .flatMap(([abbr, played]) => {
      const job = getJob(abbr);
      return job ? { job, ...statsOf(played, logs) } : [];
    });

export const computePlayerStats = (
  matches: PvpStatsMatch[],
  sources: StatSources,
  logs = NO_LOGS,
) =>
  groupBy(playedBy(matches, sources), (a) => aliasOf(a.player)).map(
    ([alias, played]) => ({
      alias,
      name: played[0]?.player.name ?? '',
      world: played[0]?.player.world ?? '',
      favoredJob: mostPlayedJob(played),
      ...statsOf(played, logs),
    }),
  );

const byMatches = (a: Tally, b: Tally) =>
  b.matches - a.matches || winDiff(b) - winDiff(a);

const tallyBy = (played: Appearance[], key: (a: Appearance) => string) =>
  groupBy(played, key)
    .map(([name, group]) => ({ name, ...localTally(group) }))
    .sort(byMatches);

const topPlayers = (played: Appearance[]) =>
  groupBy(played, (a) => aliasOf(a.player))
    .map(([alias, group]) => ({
      alias,
      name: group[0]?.player.name,
      world: group[0]?.player.world,
      job: mostPlayedJob(group),
      ...localTally(group),
    }))
    .sort(byMatches)
    .slice(0, 5);

export const computeSummary = (matches: PvpStatsMatch[]) => {
  const played = appearances(matches.filter((m) => m.localTeam));
  const on = (side: Appearance['side']) =>
    played.filter((a) => a.side === side);
  const [local, teammates, opponents] = [
    on('local'),
    on('teammate'),
    on('opponent'),
  ];
  const all = tally(matches.map((m) => matchResult(m)));
  const durations = matches.flatMap((m) => m.duration || []);
  const jobOf = (a: Appearance) => a.player.job;
  return {
    all,
    other: all.matches - all.wins - all.losses,
    averageDuration: div(total(durations), durations.length),
    localJobs: tallyBy(local, jobOf),
    arenas: groupBy(
      matches.filter((m) => m.arena),
      (m) => m.arena ?? '',
    )
      .map(([name, group]) => ({
        name,
        ...tally(group.map((m) => matchResult(m))),
      }))
      .sort(byMatches),
    teammateJobs: tallyBy(teammates, jobOf),
    opponentJobs: tallyBy(opponents, jobOf),
    teammates: topPlayers(teammates),
    opponents: topPlayers(opponents),
    local: statsOf(local, NO_LOGS),
  };
};

const otherTeam = (team: TeamName) => (team === 'Astra' ? 'Umbra' : 'Astra');

/** Only has the matches that beat all earlier ones. */
const streaks = (matches: PvpStatsMatch[], result: 'WIN' | 'LOSS') => {
  const records = new Map<PvpStatsMatch, number>();
  let length = 0;
  let longest = 0;
  for (const match of matches) {
    length = matchResult(match) === result ? length + 1 : 0;
    if (length > longest) {
      longest = length;
      records.set(match, length);
    }
  }
  return (match: PvpStatsMatch) => records.get(match);
};

type RecordRow = {
  label: string;
  value: (match: PvpStatsMatch) => number | undefined;
  format?: (value: number) => string;
  lowest?: boolean;
};

const progressOf = (match: PvpStatsMatch, winner: boolean) => {
  if (match.winner === 'Unknown') return undefined;
  const team = winner ? match.winner : otherTeam(match.winner);
  return match.teams[team]?.progress ?? 0;
};

const localBoard = (match: PvpStatsMatch) => {
  const player = localPlayer(match);
  return match.duration && player?.kills !== undefined
    ? boardOf(player)
    : undefined;
};

const killAdvantage = (match: PvpStatsMatch) => {
  const { localTeam, teams } = match;
  return localTeam && localBoard(match)
    ? teamBoard(teams[localTeam]).kills -
        teamBoard(teams[otherTeam(localTeam)]).kills
    : undefined;
};

const RECORD_SCORES: [
  key: BoardKey,
  label: string,
  perMin: (value: number) => string,
][] = [
  ['kills', 'Most kills', (v) => num(v, 2)],
  ['deaths', 'Most deaths', (v) => num(v, 2)],
  ['assists', 'Most assists', (v) => num(v, 2)],
  ['damageDealt', 'Most damage dealt', num],
  ['damageTaken', 'Most damage taken', num],
  ['hpRestored', 'Most HP restored', num],
  ['timeOnCrystal', 'Longest time on crystal', timeSpan],
];

const oneDecimal = (v: number) => String(Math.round(v * 10) / 10);

/** Grouped by match. */
export const computeRecords = (matches: PvpStatsMatch[]) => {
  const ordered = [...matches].sort((a, b) => matchTime(a) - matchTime(b));
  const rows: RecordRow[] = [
    { label: 'Longest win streak', value: streaks(ordered, 'WIN') },
    { label: 'Longest loss streak', value: streaks(ordered, 'LOSS') },
    { label: 'Longest match', value: (m) => m.duration, format: timeSpan },
    {
      label: 'Shortest match',
      value: (m) => m.duration,
      format: timeSpan,
      lowest: true,
    },
    {
      label: 'Highest loser progress',
      value: (m) => progressOf(m, false),
      format: oneDecimal,
    },
    {
      label: 'Lowest winner progress',
      value: (m) => progressOf(m, true),
      format: oneDecimal,
      lowest: true,
    },
    { label: 'Highest team kill advantage', value: killAdvantage },
    {
      label: 'Lowest team kill advantage',
      value: killAdvantage,
      lowest: true,
    },
    ...RECORD_SCORES.map(([key, label]) => ({
      label,
      value: (m: PvpStatsMatch) => localBoard(m)?.[key],
      format: key === 'timeOnCrystal' ? timeSpan : String,
    })),
    ...RECORD_SCORES.map(([key, label, format]) => ({
      label: `${label} per min`,
      value: (m: PvpStatsMatch) => {
        const board = localBoard(m);
        return board && (board[key] / (m.duration ?? 0)) * 60;
      },
      format,
    })),
  ];
  const records = rows.flatMap(({ label, value, format = String, lowest }) => {
    const sign = lowest ? -1 : 1;
    // Of equal ones, the shortest match has the highest value and the longest
    // match the lowest.
    const best = ordered
      .flatMap((match) => {
        const v = value(match);
        return v === undefined ? [] : { match, v };
      })
      .sort(
        (a, b) =>
          sign *
          (b.v - a.v || (a.match.duration ?? 0) - (b.match.duration ?? 0)),
      )[0];
    return best ? { match: best.match, label, text: format(best.v) } : [];
  });
  const byId = groupBy(records, (r) => r.match.id);
  return byId.flatMap(([, items]) =>
    items[0] ? { match: items[0].match, items } : [],
  );
};

/** Ranked matches, oldest first. */
export const computeCredit = (matches: PvpStatsMatch[]) =>
  matches
    .flatMap((match) => {
      const { matchType, rankBefore, rankAfter, duration = 0 } = match;
      if (matchType !== 'Ranked' || !rankBefore || !rankAfter) return [];
      const start = matchTime(match);
      return {
        match,
        start,
        end: match.matchEnd ?? start + duration * 1000,
        before: totalCredit(rankBefore),
        after: totalCredit(rankAfter),
      };
    })
    .sort((a, b) => a.start - b.start);
