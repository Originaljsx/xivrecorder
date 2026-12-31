import type {
  CCLogStats,
  PvpStatsKill,
  PvpStatsMatch,
  PvpStatsPlayer,
  TeamName,
} from 'main/types';
import { useMemo, type ReactNode } from 'react';
import {
  boardOf,
  derived,
  teamBoard,
  type Board,
  type DerivedKey,
} from './compute';
import { HelpMarker, Hover, ImCheckbox, ImTable, type ImColumn } from './imgui';
import {
  addTotals,
  alignLogDeaths,
  applyOptions,
  deathStats,
  LOG_NOTES,
  NO_SHIELDS,
  NO_TOTALS,
  useFlag,
  type LogOptions,
  type PlayerLog,
} from './log';
import {
  aliasOf,
  arenaName,
  CC,
  isLocal,
  jobOrder,
  localDateTimeLong,
  matchDuration,
  matchPlayers,
  num,
  pct,
  teamColor,
  TEAMS,
  timeSpan,
  withAlpha,
} from './match';
import type { TabProps } from './view';

type Values = Board & typeof NO_TOTALS;

type Row = {
  team: TeamName;
  /** Missing for team totals. */
  player?: PvpStatsPlayer;
  values: Values;
  teamValues: Values;
  derived: ReturnType<typeof derived>;
  log?: PlayerLog | undefined;
  deaths: ReturnType<typeof deathStats>;
};

type Options = LogOptions & { amplification: boolean; shields: boolean };

const rowsOf = (
  match: PvpStatsMatch,
  /** Undefined for the basic scoreboard. */
  shields: CCLogStats['shields'] | undefined,
  deaths: CCLogStats['deaths'],
  options: Options,
) =>
  TEAMS.flatMap((team): Row[] => {
    const info = match.teams[team];
    if (!info) return [];
    const logs = new Map(
      info.players.map((player) => [
        player,
        applyOptions(shields?.[player.name] ?? NO_SHIELDS, options),
      ]),
    );
    const teamTotals = [...logs.values()]
      .map((log) => log.totals)
      .reduce(addTotals, NO_TOTALS);
    const valuesOf = (board: Board, totals: typeof NO_TOTALS, extra = 0) => ({
      ...board,
      ...totals,
      hpRestored: Math.max(0, board.hpRestored - totals.hpExcluded),
      damageDealt:
        board.damageDealt + extra + (options.shields ? totals.blocked : 0),
    });
    const derivedOf = (board: Board, values: Values) =>
      derived({ ...board, hpRestored: values.hpRestored });
    const board = teamBoard(info);
    const teamValues = valuesOf(board, teamTotals);
    const names = info.players.map((p) => p.name);
    const players = info.players.map((player): Row => {
      const log = logs.get(player);
      const own = boardOf(player);
      const values = valuesOf(
        own,
        log?.totals ?? NO_TOTALS,
        options.amplification ? log?.amplified : 0,
      );
      return {
        team,
        player,
        values,
        teamValues,
        derived: derivedOf(own, values),
        log: shields && log,
        deaths: deathStats(deaths.filter((d) => d.name === player.name)),
      };
    });
    const total: Row = {
      team,
      values: teamValues,
      teamValues,
      derived: derivedOf(board, teamValues),
      deaths: deathStats(deaths.filter((d) => names.includes(d.name))),
    };
    return [total, ...players];
  });

type Column = ImColumn<Row>;
type Tip = (row: Row, log: PlayerLog) => ReactNode;

/** Names with amounts, largest first. */
const breakdown = (by: Record<string, number>) =>
  Object.entries(by)
    .sort(([, a], [, b]) => b - a)
    .map(([name, amount]) => (
      <div key={name}>
        {name}: {num(amount)}
      </div>
    ));

const damageTip: Tip = ({ player, values }, log) => {
  const { amplified, amplifiedBy } = log;
  if (!amplified && !values.blocked) return null;
  return (
    <>
      <div>Own damage: {num(player?.damageDealt ?? 0)}</div>
      {values.blocked > 0 && (
        <div>Absorbed by enemy shields: {num(values.blocked)}</div>
      )}
      {amplified > 0 && (
        <div>Added to other players&apos; damage: {num(amplified)}</div>
      )}
      <div className="pl-3">{breakdown(amplifiedBy)}</div>
    </>
  );
};

const healedTip: Tip = ({ player }, { healedBy, healedKnown }) => {
  if (healedKnown === 0) return null;
  const other = (player?.hpRestored ?? 0) - healedKnown;
  return (
    <>
      {breakdown(healedBy)}
      {other >= 1 && <div>Other: {num(other)}</div>}
    </>
  );
};

const shieldsTip =
  (what: string): Tip =>
  (_, { shieldsBy }) => (
    <>
      <div>{what}</div>
      {Object.entries(shieldsBy)
        .filter(([, [given]]) => given > 0)
        .sort(([, a], [, b]) => b[1] - a[1])
        .map(([name, [given, effective, casts]]) => (
          <div key={name}>
            {name}: {num(effective)} absorbed of {num(given)} given
            {casts > 0 &&
              ` (${casts} cast${casts === 1 ? '' : 's'}, ${num(
                effective / casts,
              )} of ${num(given / casts)} each)`}
          </div>
        ))}
    </>
  );

const amountsTip =
  (
    what: string,
    key: 'mitigatedBy' | 'healingReducedBy' | 'healedEffectiveBy',
  ): Tip =>
  (_, log) => (
    <>
      <div>{what}</div>
      {breakdown(log[key])}
    </>
  );

const effectiveTip: Tip = (_, { healedBy, healedEffectiveBy }) => (
  <>
    <div>HP this player restored, without the overheal.</div>
    {Object.keys(healedBy)
      .sort((a, b) => (healedEffectiveBy[b] ?? 0) - (healedEffectiveBy[a] ?? 0))
      .map((name) => (
        <div key={name}>
          {name}: {num(healedEffectiveBy[name] ?? 0)} of {num(healedBy[name])}
        </div>
      ))}
  </>
);

const NOTES = {
  mpOnDeath:
    'MP and Guard at each knockout come from your IINACT log, not PvpStats ' +
    '(its snapshot is taken after death, when MP is already 0). MP is the ' +
    'last value seen while the player was still alive; orange means at least ' +
    'one Recuperate (2,500 MP) went unused. A faded Guard icon means Guard was ' +
    'still on its 30s cooldown.',
  amplification:
    "Adds the extra damage other players dealt because of this player's " +
    'buffs and debuffs, like Toxikon, Chain Stratagem, Embolden or Frontline ' +
    "March.\n\nIt isn't removed from the players who dealt it, and team " +
    'totals stay the same. Direct hits only, no damage over time.\n\nHover ' +
    'Damage Dealt for a breakdown.',
  shieldDamage:
    'Adds the damage enemy shields absorbed, which the game leaves out. Team ' +
    'totals include it too.\n\nEstimated from the shield gauge, which the ' +
    'game only gives as a whole percent of max HP.\n\nHover Damage Dealt for ' +
    'a breakdown.',
  given:
    'All barriers the player cast on anyone, including unused ones.\n\n' +
    'Estimated from the shield gauge, which the game only gives as a whole ' +
    'percent of max HP. A single barrier can be off by a few hundred HP.',
  mitigated:
    "Damage prevented by the player's damage reductions, such as Guard, " +
    'Chiten, Phalanx on the party or Horrid Roar on an enemy.\n\nCalculated ' +
    'per hit from the damage that got through. Hits nullified by Mesotes ' +
    "or Hallowed Ground count as that action's usual damage. Direct hits " +
    'only, no damage over time.',
  healingReduced:
    "Enemy healing cut by the player's Sole Survivor (Plunge), Biolytic " +
    '(Biolysis) and Clawed Muse, 15% each.\n\nCalculated from each heal that ' +
    'landed on an affected player, overhealing included. Standard-issue ' +
    "Elixir and heals that come from damage dealt aren't reduced, so they " +
    "don't count.",
};

const columnsOf = (
  match: PvpStatsMatch,
  shares: boolean,
  advanced: boolean,
): Column[] => {
  const colorOf = ({ player }: Row) =>
    player && isLocal(match, player) ? CC.yellow : CC.white;
  const text = (row: Row, content: ReactNode) => (
    <span style={{ color: colorOf(row) }}>{content}</span>
  );

  const stat = (
    key: keyof Values,
    header: string,
    width: number,
    { tip, ...options }: Omit<Partial<Column>, 'tip'> & { tip?: Tip } = {},
  ): Column => {
    const isShare = (row: Row) => shares && row.player;
    const share = (row: Row) => row.values[key] / (row.teamValues[key] || 1);
    const format = key === 'timeOnCrystal' ? timeSpan : num;
    return {
      header,
      width,
      sort: (row) => (isShare(row) ? share(row) : row.values[key]),
      render: (row) => (
        <Hover tip={row.log && tip?.(row, row.log)}>
          {text(row, isShare(row) ? pct(share(row)) : format(row.values[key]))}
        </Hover>
      ),
      ...options,
      id: key in NO_TOTALS ? `shield.${key}` : key,
    };
  };

  const derivedColumn = (
    id: DerivedKey,
    header: string,
    width = 100,
    digits = 0,
  ): Column => ({
    id,
    header,
    width,
    optional: true,
    sort: (row) => row.derived[id],
    render: (row) => text(row, num(row.derived[id], digits)),
  });

  const note = (column: Column, tip: string): Column => ({ ...column, tip });

  return [
    {
      id: 'name',
      header: 'Name',
      align: 'left',
      width: 120,
      fixed: true,
      stretch: true,
      sort: (row) => row.player?.name ?? row.team,
      render: (row) => text(row, row.player?.name ?? row.team),
    },
    {
      id: 'world',
      header: 'Home World',
      align: 'left',
      width: 110,
      optional: true,
      sort: (row) => row.player?.world ?? '',
      render: (row) => text(row, row.player?.world),
    },
    {
      id: 'job',
      header: 'Job',
      align: 'center',
      width: 50,
      sort: (row) => jobOrder(row.player?.job),
      render: (row) => text(row, row.player?.job),
    },
    stat('kills', 'Kills', 52),
    stat('deaths', 'Deaths', 52),
    stat('assists', 'Assists', 52),
    stat('damageDealt', 'Damage\nDealt', 65, { tip: damageTip }),
    stat('damageTaken', 'Damage\nTaken', 65),
    stat('hpRestored', 'HP\nRestored', 65, { tip: healedTip }),
    ...(advanced
      ? [
          note(
            stat('hpEffective', 'Effective HP\nRestored', 90, {
              tip: effectiveTip,
            }),
            'HP Restored minus overhealing.',
          ),
          note(
            stat('given', 'Total\nShielding', 70, {
              tip: shieldsTip(
                'All shield this player cast, on anyone, whether or not it absorbed anything.',
              ),
            }),
            NOTES.given,
          ),
          note(
            stat('effective', 'Effective\nShielding', 75, {
              tip: shieldsTip(
                'Damage absorbed by shields this player cast, on anyone.',
              ),
            }),
            'Damage absorbed by barriers the player cast on anyone.',
          ),
          note(
            stat('absorbed', 'Absorbed\nby Shields', 70, { optional: true }),
            'Damage that barriers from anyone absorbed for this player.',
          ),
          note(
            stat('blocked', 'Damage into\nShields', 75, { optional: true }),
            'Damage this player dealt that enemy barriers absorbed.',
          ),
          note(
            stat('mitigated', 'Damage\nMitigated', 75, {
              tip: amountsTip(
                "Damage prevented by this player's damage reductions, on anyone.",
                'mitigatedBy',
              ),
            }),
            NOTES.mitigated,
          ),
          note(
            stat('healingReduced', 'Healing\nReduced', 70, {
              optional: true,
              tip: amountsTip(
                "Healing on enemies that this player's healing reductions took away.",
                'healingReducedBy',
              ),
            }),
            NOTES.healingReduced,
          ),
        ]
      : []),
    stat('timeOnCrystal', 'Time on\nCrystal', 60),
    derivedColumn('damagePerKA', 'Damage Dealt\nper Kill/Assist'),
    derivedColumn('damagePerLife', 'Damage Dealt\nper Life'),
    derivedColumn('damageTakenPerLife', 'Damage Taken\nper Life'),
    derivedColumn('hpRestoredPerLife', 'HP Restored\nper Life'),
    derivedColumn('kda', 'KDA\nRatio', 50, 2),
    {
      id: 'mpOnDeath',
      header: 'Avg. MP\non Death',
      tip: NOTES.mpOnDeath,
      width: 70,
      sort: ({ deaths }) => (deaths.mpDeaths ? deaths.averageMp : -1),
      render: (row) => {
        const { averageMp, mpDeaths, recuperate } = row.deaths;
        return (
          mpDeaths > 0 && (
            <Hover
              tip={`${recuperate} of ${mpDeaths} knockouts with enough MP left for a Recuperate.`}
            >
              {text(row, num(averageMp))}
            </Hover>
          )
        );
      },
    },
    {
      id: 'guardOnDeath',
      header: 'Guard Ready\non Death',
      width: 80,
      sort: ({ deaths: { deaths, guardReady } }) =>
        deaths ? guardReady / deaths : -1,
      render: (row) =>
        row.deaths.deaths > 0 &&
        text(row, `${row.deaths.guardReady} / ${row.deaths.deaths}`),
    },
  ];
};

const NO_KILLS: PvpStatsKill[] = [];

const Scoreboard = ({
  match,
  timeline,
  log,
  view: { shares, teamTotals, teams },
  change,
}: Omit<TabProps, 'timeline'> & {
  timeline: TabProps['timeline'] | undefined;
}) => {
  const [advanced, setAdvanced] = useFlag('advancedScoreboard');
  const [guard, setGuard] = useFlag('mitigationCountsGuard');
  const [recuperate, setRecuperate] = useFlag('healingCountsRecuperate');
  const [amplification, setAmplification] = useFlag(
    'damageCountsAmplification',
  );
  const [shields, setShields] = useFlag('damageCountsShields');
  const showLog = Boolean(log) && advanced;
  const kills = timeline?.kills ?? NO_KILLS;
  const rows = useMemo(
    () =>
      rowsOf(
        match,
        advanced ? log?.shields : undefined,
        [...alignLogDeaths(kills, log?.deaths ?? []).values()],
        { guard, recuperate, amplification, shields },
      ),
    [match, kills, log, advanced, guard, recuperate, amplification, shields],
  );
  const columns = useMemo(
    () => columnsOf(match, shares, showLog),
    [match, shares, showLog],
  );
  return (
    <div className="overflow-auto min-h-0">
      <div className="flex flex-wrap items-center gap-5 mt-4 mb-1.5">
        <HelpMarker text="Right-click table header to show and hide columns including extra metrics." />
        <ImCheckbox
          toggle
          checked={shares}
          onChange={(on) => change({ shares: on })}
          label="Show team contributions"
        />
        <ImCheckbox
          checked={teamTotals}
          onChange={(on) => change({ teamTotals: on })}
          label="Show team totals"
        />
        {showLog && (
          <>
            <ImCheckbox
              checked={guard}
              onChange={setGuard}
              label="Guard in mitigated"
              help={LOG_NOTES.guard}
            />
            <ImCheckbox
              checked={amplification}
              onChange={setAmplification}
              label="Amplification in Damage Dealt"
              help={NOTES.amplification}
            />
            <ImCheckbox
              checked={shields}
              onChange={setShields}
              label="Include damage to shields"
              help={NOTES.shieldDamage}
            />
            <ImCheckbox
              checked={recuperate}
              onChange={setRecuperate}
              label="Recuperate in HP Restored"
              help={`${LOG_NOTES.recuperate}\n\nHover HP Restored for a breakdown.`}
            />
          </>
        )}
        <span className="inline-flex gap-2.5">
          {TEAMS.map((team) => (
            <ImCheckbox
              key={team}
              checked={teams[team]}
              onChange={(on) => change({ teams: { ...teams, [team]: on } })}
              label={
                <span style={{ color: teamColor(match.localTeam, team) }}>
                  {team}
                </span>
              }
            />
          ))}
        </span>
        {log && (
          <ImCheckbox
            checked={advanced}
            onChange={setAdvanced}
            label="Advanced"
            help="Adds shielding, effective HP restored and damage mitigated, with extra options. Right-click the table header to also show healing reduced. From your IINACT log."
          />
        )}
      </div>
      <ImTable
        tableId="cc-scoreboard"
        columns={columns}
        rows={rows.filter((r) => teams[r.team] && (teamTotals || r.player))}
        rowKey={({ player, team }) => (player ? aliasOf(player) : team)}
        isPinned={(row) => !row.player}
        defaultSort={{ id: 'name', ascending: true }}
        rowStyle={({ player, team }) => ({
          background: withAlpha(
            teamColor(match.localTeam, team),
            player ? 0.3 : 0.6,
          ),
        })}
      />
    </div>
  );
};

/** The scoreboard as text, for spreadsheets. */
export const scoreboardCsv = (
  match: PvpStatsMatch,
  shields: CCLogStats['shields'] | undefined,
) => {
  const { teams } = match;
  const shieldHeaders = ['Total Shielding', 'Effective Shielding'];
  return [
    [
      'Id',
      'Start Time',
      'Arena',
      'Queue',
      'Winner',
      'Duration',
      'Astra Progress',
      'Umbra Progress',
    ],
    [
      match.id,
      localDateTimeLong(match.dutyStart),
      arenaName(match.arena),
      match.matchType,
      match.winner,
      timeSpan(matchDuration(match)),
      teams.Astra?.progress,
      teams.Umbra?.progress,
    ],
    [],
    [],
    [
      'Name',
      'HomeWorld',
      'Job',
      'Team',
      'Kills',
      'Deaths',
      'Assists',
      'Damage Dealt',
      'Damage Taken',
      'HP Restored',
      ...(shields ? shieldHeaders : []),
      'Time on Crystal',
    ],
    ...matchPlayers(match).map((p) => {
      const { given, effective } = shields?.[p.name] ?? NO_SHIELDS;
      return [
        p.name,
        p.world,
        p.job,
        p.team,
        p.kills,
        p.deaths,
        p.assists,
        p.damageDealt,
        p.damageTaken,
        p.hpRestored,
        ...(shields ? [num(given), num(effective)] : []),
        timeSpan(p.timeOnCrystal),
      ];
    }),
  ]
    .map((cells) => `${cells.join(',')}\n`)
    .join('');
};

export default Scoreboard;
