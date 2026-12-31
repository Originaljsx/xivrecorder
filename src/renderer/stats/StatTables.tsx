/** "Jobs" and "Players" of CC Stats. */
import type { PvpStatsMatch } from 'main/types';
import { useMemo, useState, type ReactNode } from 'react';
import {
  computeJobStats,
  computePlayerStats,
  winDiff,
  winRate,
  type BoardKey,
  type DerivedKey,
  type Side,
  type StatBlock,
  type StatSources,
  type Tally,
} from './compute';
import {
  HelpMarker,
  Hover,
  ImCheckbox,
  ImInput,
  ImTable,
  type ImColumn,
} from './imgui';
import { LOG_NOTES, useFlag, useLogStats } from './log';
import {
  colorScale,
  jobColor,
  num,
  pct,
  timeSpan,
  winDiffColor,
  type Range,
} from './match';
import { perMinute, RANGES } from './ranges';

type Column = ImColumn<StatBlock>;

const colored = (color: string, text: ReactNode) => (
  <span style={{ color }}>{text}</span>
);

const tallyColumns = (
  key: 'all' | 'personal' | 'teammate' | 'opponent',
  label: string,
): Column[] => {
  const column = (
    id: string,
    header: string,
    value: (tally: Tally) => number,
    format?: (value: number) => string,
  ): Column => ({
    id: `${key}.${id}`,
    header: `${label}\n${header}`,
    width: 65,
    optional: key !== 'all',
    sort: (row) => value(row[key]) || 0,
    render: (row) => {
      const text = value(row[key]);
      return format
        ? colored(winDiffColor(winDiff(row[key])), format(text))
        : text;
    },
  });
  return [
    column('matches', 'Matches', (t) => t.matches),
    column('wins', 'Wins', (t) => t.wins),
    column('losses', 'Losses', (t) => t.losses),
    column('diff', 'Win Diff.', winDiff, String),
    column('rate', 'Win Rate', winRate, pct),
  ];
};

const BOARD: [key: BoardKey, label: string, digits: number][] = [
  ['kills', 'Kills', 2],
  ['deaths', 'Deaths', 2],
  ['assists', 'Assists', 2],
  ['damageDealt', 'Damage Dealt', 0],
  ['damageTaken', 'Damage Taken', 0],
  ['hpRestored', 'HP Restored', 0],
  ['timeOnCrystal', 'Time on Crystal', 0],
  ['killsAndAssists', 'Kills/Assists', 2],
];

const boardColumns = (
  key: 'perMatch' | 'perMin' | 'contrib',
  headerOf: (label: string) => string,
  rangeOf: (key: BoardKey) => Range,
): Column[] =>
  BOARD.map(([score, label, digits]) => ({
    id: `${key}.${score}`,
    header: headerOf(label),
    width: key === 'contrib' ? 95 : 80,
    optional: key !== 'perMin' || score === 'killsAndAssists',
    sort: (row) => row[key][score],
    render: (row) => {
      const value = row[key][score];
      const amount =
        score === 'timeOnCrystal' ? timeSpan(value) : num(value, digits);
      return colored(
        colorScale(value, rangeOf(score), score === 'deaths'),
        key === 'contrib' ? pct(value) : amount,
      );
    },
  }));

const derivedColumn = (
  id: DerivedKey,
  header: string,
  format: (value: number) => string = num,
): Column => ({
  id: `derived.${id}`,
  header,
  width: 90,
  optional: true,
  sort: (row) => row.derived[id],
  render: (row) =>
    colored(colorScale(row.derived[id], RANGES[id]), format(row.derived[id])),
});

type LogColumn = {
  id: string;
  header: string;
  /** Not finite if there's no log. */
  value: (row: StatBlock) => number;
  range: Range;
  format?: (value: number) => string;
  optional?: boolean;
};

const SHIELD_COLUMNS: LogColumn[] = [
  {
    id: 'hpEffective',
    header: 'Eff. HP Restored\nPer Match',
    value: ({ log, logMatches }) => log.hpEffective / logMatches,
    range: [0, 600_000],
  },
  {
    id: 'given',
    header: 'Total Shielding\nPer Match',
    value: ({ log, logMatches }) => log.given / logMatches,
    range: [0, 250_000],
  },
  {
    id: 'effective',
    header: 'Eff. Shielding\nPer Match',
    value: ({ log, logMatches }) => log.effective / logMatches,
    range: [0, 200_000],
  },
  {
    id: 'efficiency',
    header: 'Shield\nEfficiency',
    value: ({ log }) => log.effective / log.given,
    range: [0.5, 1],
    format: pct,
    optional: true,
  },
  {
    id: 'absorbed',
    header: 'Absorbed by\nShields Per Match',
    value: ({ log, logMatches }) => log.absorbed / logMatches,
    range: [0, 200_000],
    optional: true,
  },
  {
    id: 'blocked',
    header: 'Damage into\nShields Per Match',
    value: ({ log, logMatches }) => log.blocked / logMatches,
    range: [0, 200_000],
    optional: true,
  },
  {
    id: 'mitigated',
    header: 'Dmg. Mitigated\nPer Match',
    value: ({ log, logMatches }) => log.mitigated / logMatches,
    range: [0, 250_000],
  },
];

const DEATH_COLUMNS: LogColumn[] = [
  {
    id: 'mp',
    header: 'Avg. MP\non Death',
    value: ({ deathLog }) => deathLog.averageMp,
    range: [2500, 5000],
  },
  {
    id: 'recuperate',
    header: 'Recuperate\nUnused',
    value: ({ deathLog }) => deathLog.recuperate / deathLog.mpDeaths,
    range: [0.35, 0.7],
    format: pct,
    optional: true,
  },
  {
    id: 'guard',
    header: 'Guard Ready\non Death',
    value: ({ deathLog }) => deathLog.guardReady / deathLog.deaths,
    range: [0.15, 0.45],
    format: pct,
  },
];

const logColumns = (
  prefix: 'shieldLog' | 'deathLog',
  columns: LogColumn[],
): Column[] =>
  columns.map(
    ({ id, header, value, range, format = num, optional = false }) => ({
      id: `${prefix}.${id}`,
      header,
      width: prefix === 'shieldLog' ? 95 : 85,
      optional,
      sort: (row) => (Number.isFinite(value(row)) ? value(row) : -1),
      render: (row) => {
        const v = value(row);
        const covered =
          prefix === 'shieldLog'
            ? `${row.logMatches} matches`
            : `${row.deathLog.deaths} knockouts`;
        return (
          Number.isFinite(v) && (
            <Hover
              tip={`Over ${covered} found in the IINACT log.`}
              style={{ color: colorScale(v, range, prefix === 'deathLog') }}
            >
              {format(v)}
            </Hover>
          )
        );
      },
    }),
  );

const STAT_COLUMNS: Column[] = [
  ...tallyColumns('personal', 'Your'),
  ...tallyColumns('teammate', 'Teammate'),
  ...tallyColumns('opponent', 'Opponent'),
  ...BOARD.map(
    ([key, label]): Column => ({
      id: `total.${key}`,
      header: `Total\n${label}`,
      width: 80,
      optional: true,
      sort: (row) => row.total[key],
      render: ({ total }) =>
        key === 'timeOnCrystal' ? timeSpan(total[key]) : num(total[key]),
    }),
  ),
  ...boardColumns(
    'perMatch',
    (label) => `${label}\nPer Match`,
    (key) => RANGES[key],
  ),
  ...boardColumns(
    'perMin',
    (label) => `${label}\nPer Min`,
    (key) => perMinute(RANGES[key]),
  ),
  ...boardColumns(
    'contrib',
    (label) => `Median ${label}\nContrib.`,
    () => RANGES.contrib,
  ),
  derivedColumn('damagePerKA', 'Damage Dealt\nPer Kill/Assist'),
  derivedColumn('damagePerLife', 'Damage Dealt\nPer Life'),
  derivedColumn('damageTakenPerLife', 'Damage Taken\nPer Life'),
  derivedColumn('hpRestoredPerLife', 'HP Restored\nPer Life'),
  derivedColumn('kda', 'KDA\nRatio', (v) => num(v, 2)),
  derivedColumn('killParticipation', 'Kill\nParticipation', pct),
  ...logColumns('shieldLog', SHIELD_COLUMNS),
  ...logColumns('deathLog', DEATH_COLUMNS),
];

const totals = (label: string, matches: string) =>
  tallyColumns('all', label).map((column) =>
    column.id === 'all.matches'
      ? { ...column, header: `Total\n${matches}` }
      : column,
  );

type JobRow = ReturnType<typeof computeJobStats>[number];
const JOB_COLUMNS: ImColumn<JobRow>[] = [
  {
    id: 'job',
    header: 'Job',
    align: 'left',
    width: 85,
    fixed: true,
    sort: ({ job }) => job.name,
    render: ({ job }) => job.name,
  },
  {
    id: 'role',
    header: 'Role',
    align: 'left',
    width: 50,
    sort: ({ job }) => job.role,
    render: ({ job }) => colored(jobColor(job.abbr), job.role),
  },
  ...totals('Job', 'Instances'),
  ...STAT_COLUMNS,
];

type PlayerRow = ReturnType<typeof computePlayerStats>[number];
const PLAYER_COLUMNS: ImColumn<PlayerRow>[] = [
  {
    id: 'name',
    header: 'Name',
    align: 'left',
    width: 200,
    fixed: true,
    sort: (row) => row.name,
    render: (row) => row.name,
  },
  {
    id: 'world',
    header: 'Home World',
    align: 'left',
    width: 110,
    sort: (row) => row.world,
    render: (row) => row.world,
  },
  {
    id: 'favJob',
    header: 'Favored\nJob',
    align: 'center',
    width: 50,
    sort: (row) => row.favoredJob ?? '',
    render: ({ favoredJob }) => colored(jobColor(favoredJob), favoredJob),
  },
  ...totals('Player', 'Matches').map((column) => ({
    ...column,
    optional: column.id === 'all.losses' || column.id === 'all.rate',
  })),
  ...STAT_COLUMNS,
];

const HELP = [
  'Right-click table header to show and hide columns.',
  'MP / Guard on Death come from your IINACT log (PvpStats only snapshots ' +
    'a player after death, when MP is already 0), so only matches with a log ' +
    'count. MP is the last value seen while alive. "Recuperate Unused" is the ' +
    'share of knockouts with at least 2,500 MP left.',
  LOG_NOTES.shields,
  LOG_NOTES.mitigation,
].join('\n\n');

const SOURCES: [side: Side, label: string][] = [
  ['local', 'Local Player'],
  ['teammate', 'Teammates'],
  ['opponent', 'Opponents'],
];

/** The controls and stats of both tables. */
const useStats = (
  kind: 'jobs' | 'players',
  matches: PvpStatsMatch[],
  allMatches: PvpStatsMatch[],
) => {
  const [sources, setSources] = useState<StatSources>({
    local: kind === 'jobs',
    teammate: true,
    opponent: true,
  });
  const [guard, setGuard] = useFlag('mitigationCountsGuard');
  const [recuperate, setRecuperate] = useFlag('healingCountsRecuperate');
  const logs = useLogStats(allMatches);
  const source = useMemo(
    () => ({ logs, options: { guard, recuperate } }),
    [logs, guard, recuperate],
  );
  const sourceBoxes = (
    <>
      <span>Stat source:</span>
      {SOURCES.map(([side, label]) => (
        <ImCheckbox
          key={side}
          checked={sources[side]}
          label={label}
          onChange={(on) => setSources({ ...sources, [side]: on })}
        />
      ))}
    </>
  );
  const logBoxes = (
    <>
      <HelpMarker text={HELP} />
      <ImCheckbox
        checked={guard}
        onChange={setGuard}
        label="Guard in mitigated"
        help={LOG_NOTES.guard}
      />
      <ImCheckbox
        checked={recuperate}
        onChange={setRecuperate}
        label="Recuperate in HP Restored"
        help={`${LOG_NOTES.recuperate} Only matches with an IINACT log can have it taken off.`}
      />
      {!logs && <span className="im-disabled">Reading IINACT logs...</span>}
    </>
  );
  return { args: [matches, sources, source] as const, sourceBoxes, logBoxes };
};

type Props = {
  matches: PvpStatsMatch[];
  /** Without the filters. Their logs are only read once. */
  allMatches: PvpStatsMatch[];
};

const DEFAULT_SORT = { id: 'all.matches', ascending: false };

export const Jobs = ({ matches, allMatches }: Props) => {
  const { args, sourceBoxes, logBoxes } = useStats('jobs', matches, allMatches);
  const rows = useMemo(() => computeJobStats(...args), args);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mb-1">
        {sourceBoxes}
        {logBoxes}
      </div>
      <div className="im-child flex-1 !p-0">
        <ImTable
          tableId="cc-jobs"
          columns={JOB_COLUMNS}
          rows={rows}
          rowKey={({ job }) => job.abbr}
          defaultSort={DEFAULT_SORT}
          hoverRows
          style={{}}
        />
      </div>
    </>
  );
};

export const Players = ({ matches, allMatches }: Props) => {
  const { args, sourceBoxes, logBoxes } = useStats(
    'players',
    matches,
    allMatches,
  );
  const [minMatches, setMinMatches] = useState('1');
  const [search, setSearch] = useState('');
  const players = useMemo(() => computePlayerStats(...args), args);
  const rows = useMemo(
    () =>
      players.filter(
        ({ alias, all }) =>
          all.matches >= (parseInt(minMatches, 10) || 0) &&
          alias.toLowerCase().includes(search.trim().toLowerCase()),
      ),
    [players, minMatches, search],
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 mb-1">
        {sourceBoxes}
        <span className="inline-flex items-center gap-1.5">
          Min. matches:
          <ImInput value={minMatches} onChange={setMinMatches} width={40} />
        </span>
        <ImInput
          value={search}
          onChange={setSearch}
          hint="Search..."
          width={160}
        />
        {logBoxes}
      </div>
      <div className="im-child flex-1 !p-0">
        <ImTable
          tableId="cc-players"
          columns={PLAYER_COLUMNS}
          rows={rows}
          rowKey={({ alias }) => alias}
          defaultSort={DEFAULT_SORT}
          hoverRows
          style={{}}
        />
      </div>
    </>
  );
};
