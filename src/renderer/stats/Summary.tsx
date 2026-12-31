import type { PvpStatsMatch } from 'main/types';
import { useMemo, type ReactNode } from 'react';
import {
  computeSummary,
  winDiff,
  winRate,
  type Board,
  type BoardKey,
  type StatBlock,
  type Tally,
} from './compute';
import { HelpMarker, Hover, Lines, Separator } from './imgui';
import {
  arenaName,
  CC,
  colorScale,
  getJob,
  jobColor,
  num,
  pct,
  timeSpan,
  winDiffColor,
} from './match';
import { perMinute, RANGES } from './ranges';

const Section = ({
  title,
  help,
  children,
}: {
  title: string;
  help?: string;
  children: ReactNode;
}) => (
  <>
    <Separator />
    <div className="flex gap-1.5">
      <span style={{ color: CC.yellow }}>{title}:</span>
      {help && <HelpMarker text={help} />}
    </div>
    {children}
  </>
);

type Column<T> = [header: string, render: (row: T) => ReactNode];

/** Without rows, nothing is shown. */
const Table = <T extends { name?: string | undefined }>({
  title,
  rows,
  columns,
}: {
  title: string;
  rows: T[];
  columns: Column<T>[];
}) =>
  rows.length > 0 && (
    <Section title={title}>
      <table className="im-table mb-1">
        <thead>
          <tr>
            {columns.map(([header], i) => (
              <th
                key={header}
                className={i ? '!text-right' : ''}
                style={{ minWidth: i ? 60 : 250 }}
              >
                <Lines text={header} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              {columns.map(([header, render], i) => (
                <td key={header} className={i ? 'im-num' : ''}>
                  {render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );

const matchesAndWins: Column<Tally>[] = [
  ['Matches', (row) => row.matches],
  ['Wins', (row) => row.wins],
];

const WIN_RATE: Column<Tally> = [
  'Win Rate',
  (row) => (
    <span style={{ color: winDiffColor(winDiff(row)) }}>
      {pct(winRate(row), 2)}
    </span>
  ),
];

type NamedTally = Tally & { name: string };

const JOB_COLUMNS: Column<NamedTally>[] = [
  ['Name', ({ name }) => getJob(name)?.name ?? name],
  [
    'Role',
    ({ name }) => (
      <span style={{ color: jobColor(name) }}>{getJob(name)?.role}</span>
    ),
  ],
  ...matchesAndWins,
  WIN_RATE,
];

const ARENA_COLUMNS: Column<NamedTally>[] = [
  ['Name', ({ name }) => arenaName(name)],
  ...matchesAndWins,
  WIN_RATE,
];

const PLAYER_COLUMNS: Column<
  ReturnType<typeof computeSummary>['teammates'][number]
>[] = [
  ['Name', ({ name, world }) => <Hover tip={world}>{name}</Hover>],
  [
    'Favored\nJob',
    ({ job }) => <span style={{ color: jobColor(job) }}>{job}</span>,
  ],
  ...matchesAndWins,
  [
    'Win Diff.',
    (row) => (
      <span style={{ color: winDiffColor(winDiff(row)) }}>{winDiff(row)}</span>
    ),
  ],
];

const SCORES: [key: BoardKey, header: string, digits: number][] = [
  ['kills', 'Kills', 2],
  ['deaths', 'Deaths', 2],
  ['assists', 'Assists', 2],
  ['damageDealt', 'Damage\nDealt', 0],
  ['damageTaken', 'Damage\nTaken', 0],
  ['hpRestored', 'HP\nRestored', 0],
  ['timeOnCrystal', 'Time on\nCrystal', 0],
];

const Performance = ({ stats }: { stats: StatBlock }) => {
  const { kda, killParticipation } = stats.derived;
  const amount = (key: BoardKey, digits: number, board: Board) =>
    key === 'timeOnCrystal' ? timeSpan(board[key]) : num(board[key], digits);
  const row = (
    board: Board,
    rangeOf: (key: BoardKey) => readonly [number, number],
    format: typeof amount,
  ) => (
    <tr>
      {SCORES.map(([key, , digits]) => (
        <td
          key={key}
          className="im-num"
          style={{
            color: colorScale(board[key], rangeOf(key), key === 'deaths'),
          }}
        >
          {format(key, digits, board)}
        </td>
      ))}
    </tr>
  );
  return (
    <Section
      title="Average Performance"
      help={
        '1st row: average per match.\n2nd row: average per minute.\n' +
        '3rd row: median team contribution per match.'
      }
    >
      <div>
        KDA:{' '}
        <span style={{ color: colorScale(kda, RANGES.kda) }}>
          {num(kda, 2)}
        </span>{' '}
        Kill Participation Rate:{' '}
        <span
          style={{
            color: colorScale(killParticipation, RANGES.killParticipation),
          }}
        >
          {pct(killParticipation)}
        </span>
      </div>
      <table className="im-table mb-1">
        <thead>
          <tr>
            {SCORES.map(([key, header]) => (
              <th key={key} className="!text-right" style={{ minWidth: 76 }}>
                <Lines text={header} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row(stats.perMatch, (key) => RANGES[key], amount)}
          {row(stats.perMin, (key) => perMinute(RANGES[key]), amount)}
          {row(
            stats.contrib,
            () => RANGES.contrib,
            (key, _, board) => pct(board[key]),
          )}
        </tbody>
      </table>
    </Section>
  );
};

const Summary = ({ matches }: { matches: PvpStatsMatch[] }) => {
  const s = useMemo(() => computeSummary(matches), [matches]);
  if (s.all.matches === 0) {
    return <span className="im-disabled">No matches for given filters.</span>;
  }
  const totals: [label: string, value: ReactNode, extra?: string][] = [
    ['Matches', s.all.matches],
    ['Wins', s.all.wins, pct(winRate(s.all), 2)],
    ['Losses', s.all.losses],
    ...(s.other ? [['Other', s.other] as [string, number]] : []),
    ['Average match length', timeSpan(s.averageDuration)],
  ];
  return (
    <div className="overflow-auto flex-1 min-h-0">
      <table className="mb-1">
        <tbody>
          {totals.map(([label, value, extra]) => (
            <tr key={label}>
              <td className="im-num pr-2.5" style={{ width: 170 }}>
                {label}:
              </td>
              <td className="im-num" style={{ width: 45 }}>
                {value}
              </td>
              <td className="im-num" style={{ width: 70 }}>
                {extra}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Table title="Jobs Played" rows={s.localJobs} columns={JOB_COLUMNS} />
      {s.local.boards > 0 && <Performance stats={s.local} />}
      <Table title="Arenas" rows={s.arenas} columns={ARENA_COLUMNS} />
      <Table
        title="Teammates' Jobs Played"
        rows={s.teammateJobs}
        columns={JOB_COLUMNS}
      />
      <Table
        title="Opponents' Jobs Played"
        rows={s.opponentJobs}
        columns={JOB_COLUMNS}
      />
      <Table
        title="Top Teammates"
        rows={s.teammates}
        columns={PLAYER_COLUMNS}
      />
      <Table
        title="Top Opponents"
        rows={s.opponents}
        columns={PLAYER_COLUMNS}
      />
    </div>
  );
};

export default Summary;
