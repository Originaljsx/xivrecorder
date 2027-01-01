/** "Jobs" and "Players" of CC Stats. */
import { t } from '../lang';
import type { Match } from '../types';
import { faCopy } from '@fortawesome/free-solid-svg-icons/faCopy';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  computeJobStats,
  computePlayerStats,
  winDiff,
  winRate,
  type BoardKey,
  type DerivedKey,
  type StatBlock,
  type StatSources,
  type Tally,
} from './compute';
import FaIcon from './FaIcon';
import type { CCFilters } from './filter';
import {
  HelpMarker,
  Hover,
  ImButton,
  ImCheckbox,
  ImInput,
  ImSlider,
  ImTable,
  Pager,
  sortRows,
  type ImColumn,
  type Sort,
} from './imgui';
import {
  colorScale,
  jobColor,
  jobOrder,
  num,
  pct,
  ROLES,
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
  widths: number[],
): Column[] => {
  const column = (
    id: string,
    header: string,
    value: (tally: Tally) => number,
    format?: (value: number) => string,
  ): Column => ({
    id: `${key}.${id}`,
    header: `${t(label)}\n${t(header)}`,
    optional: key !== 'all',
    sort: (row) => value(row[key]) || 0,
    render: (row) => {
      const v = value(row[key]);
      return format ? colored(winDiffColor(winDiff(row[key])), format(v)) : v;
    },
  });
  return [
    column('matches', 'Matches', (t) => t.matches),
    column('wins', 'Wins', (t) => t.wins),
    column('losses', 'Losses', (t) => t.losses),
    column('diff', 'Win Diff.', winDiff, String),
    column('rate', 'Win Rate', winRate, pct),
  ].map((c, i) => ({ ...c, width: widths[i] ?? 0 }));
};

type Widths = Record<'total' | 'perMatch' | 'perMin', number>;
const BOARD: [key: BoardKey, label: string, digits: number, Widths][] = [
  ['kills', 'Kills', 2, { total: 45, perMatch: 68, perMin: 55 }],
  ['deaths', 'Deaths', 2, { total: 45, perMatch: 68, perMin: 55 }],
  ['assists', 'Assists', 2, { total: 45, perMatch: 68, perMin: 55 }],
  ['damageDealt', 'Damage Dealt', 0, { total: 105, perMatch: 90, perMin: 90 }],
  ['damageTaken', 'Damage Taken', 0, { total: 105, perMatch: 90, perMin: 90 }],
  ['hpRestored', 'HP Restored', 0, { total: 105, perMatch: 90, perMin: 90 }],
  [
    'timeOnCrystal',
    'Time on Crystal',
    0,
    { total: 70, perMatch: 95, perMin: 95 },
  ],
  [
    'killsAndAssists',
    'Kills/Assists',
    2,
    { total: 70, perMatch: 80, perMin: 80 },
  ],
];

const boardColumns = (
  key: 'perMatch' | 'perMin' | 'contrib',
  headerOf: (label: string) => string,
  rangeOf: (key: BoardKey) => Range,
): Column[] =>
  BOARD.map(([score, label, digits, widths]) => ({
    id: `${key}.${score}`,
    header: headerOf(label),
    width: key === 'contrib' ? 105 : widths[key],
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
  width: number,
  format: (value: number) => string = num,
): Column => ({
  id: `derived.${id}`,
  header,
  width,
  optional: true,
  sort: (row) => row.derived[id],
  render: (row) =>
    colored(
      colorScale(row.derived[id], RANGES[id], id === 'damagePerKA'),
      format(row.derived[id]),
    ),
});

const STAT_COLUMNS: Column[] = [
  ...tallyColumns('teammate', 'Teammate', [65, 65, 65, 65, 65]),
  ...tallyColumns('opponent', 'Opponent', [65, 65, 65, 65, 65]),
  ...BOARD.map(
    ([key, label, , { total: width }]): Column => ({
      id: `total.${key}`,
      header: `${t('Total')}\n${t(label)}`,
      width,
      optional: true,
      sort: (row) => row.total[key],
      render: ({ total }) =>
        key === 'timeOnCrystal'
          ? timeSpan(total[key])
          : total[key].toLocaleString('en-US'),
    }),
  ),
  ...boardColumns(
    'perMatch',
    (label) => `${t(label)}\n${t('Per Match')}`,
    (key) => RANGES[key],
  ),
  ...boardColumns(
    'perMin',
    (label) => `${t(label)}\n${t('Per Min')}`,
    (key) => perMinute(RANGES[key]),
  ),
  ...boardColumns(
    'contrib',
    (label) => t('Median {0}\nContrib.', t(label)),
    () => RANGES.contrib,
  ),
  derivedColumn('damagePerKA', 'Damage Dealt\nPer Kill/Assist', 90),
  derivedColumn('damagePerLife', 'Damage Dealt\nPer Life', 90),
  derivedColumn('damageTakenPerLife', 'Damage Taken\nPer Life', 90),
  derivedColumn('hpRestoredPerLife', 'HP Restored\nPer Life', 90),
  derivedColumn('kda', 'KDA\nRatio', 45, (v) => num(v, 2)),
  derivedColumn('killParticipation', 'Kill\nParticipation', 85, pct),
];

const YOUR_COLUMNS = tallyColumns('personal', 'Your', [55, 45, 45, 58, 58]);

const totals = (label: string, matches: string, widths: number[]) =>
  tallyColumns('all', label, widths).map((column) =>
    column.id === 'all.matches'
      ? { ...column, header: `${t('Total')}\n${t(matches)}` }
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
    sort: ({ job }) => jobOrder(job.abbr),
    render: ({ job }) => t(job.name),
    csv: ({ job }) => job.name,
  },
  {
    id: 'role',
    header: 'Role',
    align: 'left',
    width: 50,
    sort: ({ job }) => ROLES.indexOf(job.role),
    render: ({ job }) => colored(jobColor(job.abbr), t(job.role)),
    csv: ({ job }) => job.role,
  },
  ...totals('Job', 'Instances', [60, 40, 45, 50, 50]),
  ...YOUR_COLUMNS,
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
    render: ({ name, links }) => (
      <Hover
        tip={
          links.length > 0 &&
          `${t('Including stats for:')}\n\n${links
            .map(([alias, matches]) => `[${alias}, ${matches}]`)
            .join('\n')}`
        }
      >
        {name}
      </Hover>
    ),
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
    sort: (row) => jobOrder(row.favoredJob),
    csv: (row) => row.favoredJob ?? '',
    render: ({ favoredJob }) => colored(jobColor(favoredJob), favoredJob),
  },
  ...totals('Player', 'Matches', [55, 40, 45, 50, 60]).map((column) => ({
    ...column,
    optional: column.id === 'all.losses' || column.id === 'all.rate',
  })),
  ...YOUR_COLUMNS.slice(1),
  ...STAT_COLUMNS,
];

const PAGE = 100;

/** A page of the sorted rows, with the controls over and under it. */
const StatTable = <T extends StatBlock>({
  kind,
  columns,
  rows,
  rowKey,
  children,
}: {
  kind: 'jobs' | 'players';
  columns: ImColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** After the buttons. */
  children?: ReactNode;
}) => {
  const [sort, setSort] = useState<Sort | undefined>(() => ({
    id: columns[0]?.id ?? '',
    ascending: true,
  }));
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [rows, sort]);
  const sorted = useMemo(
    () => sortRows(rows, columns, sort),
    [rows, columns, sort],
  );
  const shown = sorted.slice(page * PAGE, (page + 1) * PAGE);
  const copy = () => {
    const cells = [
      columns.map((c) => c.header.replaceAll('\n', ' ')),
      ...shown.map((row) =>
        columns.map((c) => c.csv?.(row) ?? c.sort?.(row) ?? ''),
      ),
    ];
    const text = cells.map((row) => `${row.join(',')},\n`).join('');
    void navigator.clipboard.writeText(text);
  };
  return (
    <>
      <div className="flex items-center gap-2">
        <HelpMarker text="Right-click table header for column options." />
        <ImButton icon tip="Copy CSV to clipboard" onClick={copy}>
          <FaIcon icon={faCopy.icon} />
        </ImButton>
        {children}
      </div>
      <div className="flex-1 min-h-0 overflow-auto mt-1">
        <ImTable
          tableId={`cc-${kind}`}
          columns={columns}
          rows={shown}
          rowKey={rowKey}
          sort={sort}
          onSort={setSort}
          hoverRows
          borders
          freeze
          style={{}}
        />
      </div>
      <Pager page={page} size={PAGE} total={rows.length} onChange={setPage} />
    </>
  );
};

const InheritBox = ({
  inherit,
  setInherit,
}: {
  inherit: boolean;
  setInherit: (on: boolean) => void;
}) => (
  <ImCheckbox
    checked={inherit}
    onChange={setInherit}
    label="Inherit from player filter"
    help="Will only include stats for players who match all conditions of the player filter."
  />
);

type Props = {
  matches: Match[];
  filters: CCFilters;
};

const SOURCES: [source: keyof StatSources, label: string][] = [
  ['local', 'Local Player'],
  ['teammate', 'Teammates'],
  ['opponent', 'Opponents'],
  ['spectated', 'Spectated Matches'],
];

export const Jobs = ({ matches, filters }: Props) => {
  const [sources, setSources] = useState<StatSources>({
    local: true,
    teammate: true,
    opponent: true,
    spectated: true,
  });
  const [inherit, setInherit] = useState(false);
  const player = inherit ? filters : undefined;
  const rows = useMemo(
    () => computeJobStats(matches, sources, player),
    [matches, sources, player],
  );
  return (
    <>
      <div className="flex gap-2 mb-1">
        <span className="whitespace-nowrap">{t('Include stats from:')}</span>
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: 'repeat(4, max-content)' }}
        >
          <ImCheckbox
            checked={Object.values(sources).every(Boolean)}
            label="Select All"
            onChange={(on) =>
              setSources({
                local: on,
                teammate: on,
                opponent: on,
                spectated: on,
              })
            }
          />
          <span className="col-span-3">
            <InheritBox {...{ inherit, setInherit }} />
          </span>
          {SOURCES.map(([source, label]) => (
            <span key={source} className="pr-4">
              <ImCheckbox
                checked={sources[source]}
                label={label}
                onChange={(on) => setSources({ ...sources, [source]: on })}
              />
            </span>
          ))}
        </div>
      </div>
      <StatTable
        kind="jobs"
        columns={JOB_COLUMNS}
        rows={rows}
        rowKey={({ job }) => job.abbr}
      />
    </>
  );
};

/** Any of the names, which are separated by commas. */
const isFound = ({ alias, links }: PlayerRow, search: string) => {
  if (!search) return true;
  const names = [alias, ...links.map(([name]) => name)].map((name) =>
    name.toLowerCase(),
  );
  return search
    .toLowerCase()
    .trim()
    .split(',')
    .filter(Boolean)
    .some((text) => names.some((name) => name.includes(text.trim())));
};

export const Players = ({ matches, filters }: Props) => {
  const [inherit, setInherit] = useState(false);
  const [minMatches, setMinMatches] = useState(1);
  const [search, setSearch] = useState('');
  const filter = inherit ? filters : undefined;
  const players = useMemo(
    () => computePlayerStats(matches, filter),
    [matches, filter],
  );
  const rows = useMemo(
    () =>
      players.filter(
        (row) => row.all.matches >= minMatches && isFound(row, search),
      ),
    [players, minMatches, search],
  );
  return (
    <>
      <InheritBox {...{ inherit, setInherit }} />
      <div className="flex items-center gap-2 my-1">
        <ImSlider
          value={minMatches}
          onChange={setMinMatches}
          min={1}
          max={100}
          label="Min. matches"
          width={250}
        />
        <ImInput
          value={search}
          onChange={setSearch}
          hint="Search..."
          width={250}
        />
        <HelpMarker text="Comma separate multiple players." />
      </div>
      <StatTable
        kind="players"
        columns={PLAYER_COLUMNS}
        rows={rows}
        rowKey={({ alias }) => alias}
      >
        <span className="whitespace-pre">
          {t('Total players:   {0}', rows.length)}
        </span>
      </StatTable>
    </>
  );
};
