import { t } from '../lang';
import type { Match, MatchPlayer, Team, Scores, TeamName } from '../types';
import { isOtherPlayer, type CCFilters } from './filter';
import { mainAlias } from './links';
import {
  aliasOf,
  isLocal,
  JOBS,
  localPlayer,
  matchPlayers,
  matchResult,
  matchTime,
  num,
  timeSpan,
  totalCredit,
} from './match';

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

/** NaN if the log doesn't have the crystal. */
const scoreOf = (scores: Scores, key: Score) =>
  scores[key] ?? (key === 'timeOnCrystal' ? NaN : 0);

export const boardOf = (scores: Scores) =>
  boardFrom((key) =>
    key === 'killsAndAssists'
      ? (scores.kills ?? 0) + (scores.assists ?? 0)
      : scoreOf(scores, key),
  );

/** The scoreboard's own totals where it has them. */
export const teamBoard = (team?: Team) => {
  const sum = (key: Score) =>
    team?.[key] ?? total((team?.players ?? []).map((p) => scoreOf(p, key)));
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

type Side = 'local' | 'teammate' | 'opponent' | 'spectated';

/** A player in a match. */
type Appearance = { match: Match; player: MatchPlayer; side: Side };

const sideOf = (match: Match, player: MatchPlayer): Side => {
  if (isLocal(match, player)) return 'local';
  if (!match.localTeam) return 'spectated';
  return player.team === match.localTeam ? 'teammate' : 'opponent';
};

const appearances = (matches: Match[]): Appearance[] =>
  matches.flatMap((match) =>
    matchPlayers(match).map((player) => ({
      match,
      player,
      side: sideOf(match, player),
    })),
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

/** World names have no spaces. */
const namesOf = (alias: string) => {
  const end = alias.lastIndexOf(' ');
  return { name: alias.slice(0, end), world: alias.slice(end + 1) };
};

const localTally = (played: { match: Match }[]) =>
  tally(played.map(({ match }) => matchResult(match)));

const middle = (numbers: number[]) =>
  numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0;

const statsOf = (played: Appearance[]) => {
  const boards = played
    .filter(({ player }) => player.kills !== undefined)
    .map(({ match, player }) => ({
      own: boardOf(player),
      team: teamBoard(match.teams[player.team]),
      minutes: (match.duration ?? 0) / 60,
    }));
  const known = (key: BoardKey) =>
    boards.filter(({ own }) => !Number.isNaN(own[key]));
  const sums = boardFrom((key) => {
    const some = known(key);
    if (boards.length && !some.length) return NaN;
    return total(some.map(({ own }) => own[key]));
  });
  const minutes = total(played.map(({ match }) => match.duration ?? 0)) / 60;
  const unknownMinutes = (key: BoardKey) =>
    total(
      boards
        .filter(({ own }) => Number.isNaN(own[key]))
        .map((board) => board.minutes),
    );
  const teamKills = total(boards.map(({ team }) => team.kills));
  return {
    all: tally(
      played.map(({ match, player }) => matchResult(match, player.team)),
    ),
    /** With and against them. */
    personal: localTally(
      played.filter((a) => a.side === 'teammate' || a.side === 'opponent'),
    ),
    teammate: localTally(played.filter((a) => a.side === 'teammate')),
    opponent: localTally(played.filter((a) => a.side === 'opponent')),
    boards: boards.length,
    total: sums,
    perMatch: boardFrom((key) =>
      Number.isNaN(sums[key]) ? NaN : div(sums[key], known(key).length),
    ),
    perMin: boardFrom((key) =>
      Number.isNaN(sums[key])
        ? NaN
        : div(sums[key], minutes - unknownMinutes(key)),
    ),
    /** Median share of the team's total. */
    contrib: boardFrom((key) =>
      Number.isNaN(sums[key])
        ? NaN
        : middle(known(key).map(({ own, team }) => div(own[key], team[key]))),
    ),
    derived: derived(sums, teamKills),
  };
};

export type StatBlock = ReturnType<typeof statsOf>;

export type StatSources = Record<
  'local' | 'teammate' | 'opponent' | 'spectated',
  boolean
>;

const isCounted = ({ side }: Appearance, sources: StatSources) =>
  // Spectated players count as opponents too.
  side === 'spectated' ? sources.spectated && sources.opponent : sources[side];

/** All jobs, also those nobody played. */
export const computeJobStats = (
  matches: Match[],
  sources: StatSources,
  filters?: CCFilters,
) => {
  const played = new Map(
    groupBy(
      appearances(matches).filter(
        (a) =>
          isCounted(a, sources) &&
          (!filters || isOtherPlayer(a.match, a.player, filters)),
      ),
      (a) => a.player.job,
    ),
  );
  return JOBS.map((job) => ({
    job,
    ...statsOf(played.get(job.abbr) ?? []),
  }));
};

/** Linked characters count as one. */
export const computePlayerStats = (matches: Match[], filters?: CCFilters) =>
  groupBy(
    appearances(matches).filter(
      (a) => !filters || isOtherPlayer(a.match, a.player, filters),
    ),
    (a) => mainAlias(aliasOf(a.player)),
  ).map(([alias, played]) => ({
    ...namesOf(alias),
    alias,
    favoredJob: groupBy(played, (a) => a.player.job).sort(
      ([, a], [, b]) => b.length - a.length,
    )[0]?.[0],
    /** The other characters, with their matches. */
    links: groupBy(played, (a) => aliasOf(a.player))
      .filter(([name]) => name !== alias)
      .map(([name, theirs]) => [name, theirs.length] as const),
    ...statsOf(played),
  }));

const byMatches = (a: Tally, b: Tally) => b.matches - a.matches;

const tallyBy = (played: Appearance[], key: (a: Appearance) => string) =>
  groupBy(played, key)
    .map(([name, group]) => ({ name, ...localTally(group) }))
    .sort(byMatches);

/** Best first, or with `sign` -1 worst first. Then fewest matches first. */
const topPlayers = (played: Appearance[], sign: 1 | -1) => {
  const byWinDiff = (a: Tally, b: Tally) => sign * (winDiff(b) - winDiff(a));
  return groupBy(played, (a) => mainAlias(aliasOf(a.player)))
    .map(([alias, group]) => ({
      ...namesOf(alias),
      job: tallyBy(group, (a) => a.player.job).sort(byWinDiff)[0]?.name,
      ...localTally(group),
    }))
    .sort((a, b) => byWinDiff(a, b) || a.matches - b.matches)
    .slice(0, 5);
};

export const computeSummary = (matches: Match[]) => {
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
    teammates: topPlayers(teammates, 1),
    opponents: topPlayers(opponents, -1),
    local: statsOf(local),
  };
};

const otherTeam = (team: TeamName) => (team === 'Astra' ? 'Umbra' : 'Astra');

/** Only has the matches that beat all earlier ones. */
const streaks = (matches: Match[], result: 'WIN' | 'LOSS') => {
  const records = new Map<Match, number>();
  let length = 0;
  let longest = 0;
  for (const match of matches) {
    length = matchResult(match) === result ? length + 1 : 0;
    if (length > longest) {
      longest = length;
      records.set(match, length);
    }
  }
  return (match: Match) => records.get(match);
};

type RecordRow = {
  label: string;
  value: (match: Match) => number | undefined;
  format?: (value: number) => string;
  lowest?: boolean;
};

const progressOf = (match: Match, winner: boolean) => {
  if (match.winner === 'Unknown') return undefined;
  const team = winner ? match.winner : otherTeam(match.winner);
  return match.teams[team]?.progress;
};

const localBoard = (match: Match) => {
  const player = localPlayer(match);
  return match.duration && player?.kills !== undefined
    ? boardOf(player)
    : undefined;
};

const localScore = (match: Match, key: BoardKey) => {
  const score = localBoard(match)?.[key];
  return Number.isNaN(score) ? undefined : score;
};

const killAdvantage = (match: Match) => {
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
export const computeRecords = (matches: Match[]) => {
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
      value: (m: Match) => localScore(m, key),
      format: key === 'timeOnCrystal' ? timeSpan : String,
    })),
    ...RECORD_SCORES.map(([key, label, format]) => ({
      label: t('{0} per min', t(label)),
      value: (m: Match) => {
        const score = localScore(m, key);
        return score && (score / (m.duration ?? 0)) * 60;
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
export const computeCredit = (matches: Match[]) =>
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
