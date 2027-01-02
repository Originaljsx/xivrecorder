import { t } from '../lang';
import type { MatchStats, Match, MatchPlayer, TeamName } from '../types';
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
  applyOptions,
  NO_SHIELDS,
  NO_TOTALS,
  type LogOptions,
  type PlayerLog,
} from './log';
import {
  aliasOf,
  arenaName,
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
import { getSettings, useFlag, useSettings } from './settings';
import type { TabProps } from './view';

type Values = Board & typeof NO_TOTALS;

type Row = {
  team: TeamName;
  /** Missing for team totals. */
  player?: MatchPlayer;
  values: Values;
  teamValues: Values;
  derived: ReturnType<typeof derived>;
  log?: PlayerLog | undefined;
};

type Options = LogOptions & { amplification: boolean; shields: boolean };

const rowsOf = (
  match: Match,
  /** Undefined for the basic scoreboard. */
  shields: MatchStats['shields'] | undefined,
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
      };
    });
    const total: Row = {
      team,
      values: teamValues,
      teamValues,
      derived: derivedOf(board, teamValues),
    };
    return [total, ...players];
  });

type Column = ImColumn<Row>;
type Tip = (row: Row, log: PlayerLog) => ReactNode;

/** Names with amounts, largest first. */
const breakdown = (by: Record<string, number>) =>
  Object.entries(by)
    .filter(([, amount]) => amount >= 0.5)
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
      <div>
        {t('Own damage')}: {num(player?.damageDealt ?? 0)}
      </div>
      {values.blocked > 0 && (
        <div>
          {t('Absorbed by enemy shields')}: {num(values.blocked)}
        </div>
      )}
      {amplified > 0 && (
        <div>
          {t("Added to other players' damage")}: {num(amplified)}
        </div>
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
      {other >= 1 && <div>{`${t('Other')}: ${num(other)}`}</div>}
    </>
  );
};

const shieldsTip: Tip = (_, { shieldsBy, totals }) => {
  const shields = Object.entries(shieldsBy).sort(([, a], [, b]) => b[0] - a[0]);
  if (!shields.length) return null;
  return (
    <>
      {shields.map(([name, [given, effective, times]]) => (
        <div key={name}>
          {name}: {t('{0} absorbed of {1} given', num(effective), num(given))}
          {times > 0 &&
            ` ${t(
              '({0}x, {1} of {2} each)',
              times,
              num(effective / times),
              num(given / times),
            )}`}
        </div>
      ))}
      <div>
        {t(
          'Barriers absorbed {0} damage for this player.',
          num(totals.absorbed),
        )}
      </div>
    </>
  );
};

const amountsTip =
  (key: 'mitigatedBy' | 'healingReducedBy'): Tip =>
  (_, log) => {
    const lines = breakdown(log[key]);
    return lines.length > 0 && lines;
  };

const effectiveTip: Tip = (_, { healedBy, healedEffectiveBy }) => {
  const names = Object.keys(healedEffectiveBy).sort(
    (a, b) => (healedEffectiveBy[b] ?? 0) - (healedEffectiveBy[a] ?? 0),
  );
  return (
    names.length > 0 &&
    names.map((name) => (
      <div key={name}>
        {name}:{' '}
        {t('{0} of {1}', num(healedEffectiveBy[name]), num(healedBy[name]))}
      </div>
    ))
  );
};

const NOTES = {
  advanced:
    'Adds shielding, effective HP restored and damage mitigated, with extra ' +
    'options. Right-click the table header to also show healing reduced.',
  guard: 'Includes damage prevented by Guard, which every job has.',
  recuperate:
    'Includes healing from Recuperate and Standard-issue Elixir, which every ' +
    'job has.\n\nHover HP Restored for a breakdown.',
  hpEffective:
    'HP Restored minus overhealing.\n\nBased on the HP your client had for ' +
    'the target when the heal landed, so it can be off by a few percent.',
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
  match: Match,
  shares: boolean,
  advanced: boolean,
): Column[] => {
  const { localPlayer, playerRowText, teamRowText } = getSettings().colors;
  const colorOf = ({ player }: Row) => {
    if (!player) return teamRowText;
    return isLocal(match, player) ? localPlayer : playerRowText;
  };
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
          {text(
            row,
            isShare(row) && !Number.isNaN(row.values[key])
              ? pct(share(row))
              : format(row.values[key]),
          )}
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
      render: (row) => text(row, row.player?.name ?? t(row.team)),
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
            stat('hpEffective', 'Effective HP\nRestored', 85, {
              tip: effectiveTip,
            }),
            NOTES.hpEffective,
          ),
          note(
            stat('given', 'Total\nShielding', 70, { tip: shieldsTip }),
            NOTES.given,
          ),
          note(
            stat('effective', 'Effective\nShielding', 70, { tip: shieldsTip }),
            'Damage absorbed by barriers the player cast on anyone.',
          ),
          note(
            stat('mitigated', 'Damage\nMitigated', 70, {
              tip: amountsTip('mitigatedBy'),
            }),
            NOTES.mitigated,
          ),
          note(
            stat('healingReduced', 'Healing\nReduced', 65, {
              optional: true,
              tip: amountsTip('healingReducedBy'),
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
  ];
};

const Scoreboard = ({
  match,
  log,
  view: { shares, teamTotals, teams },
  change,
}: Omit<TabProps, 'timeline'>) => {
  const [advanced, setAdvanced] = useFlag('advancedScoreboard');
  const [guard, setGuard] = useFlag('mitigationCountsGuard');
  const [recuperate, setRecuperate] = useFlag('healingCountsRecuperate');
  const [amplification, setAmplification] = useFlag(
    'damageCountsAmplification',
  );
  const [shields, setShields] = useFlag('damageCountsShields');
  const { anchorTeamStats, playerRowAlpha, teamRowAlpha, stretchColumns } =
    useSettings();
  const showLog = Boolean(log) && advanced;
  const rows = useMemo(
    () =>
      rowsOf(match, showLog ? log?.shields : undefined, {
        guard: guard || !showLog,
        recuperate: recuperate || !showLog,
        amplification: amplification && showLog,
        shields: shields && showLog,
      }),
    [match, log, showLog, guard, recuperate, amplification, shields],
  );
  const columns = columnsOf(match, shares, showLog);
  return (
    <div className="overflow-auto min-h-0">
      <div className="flex items-center gap-5 mt-4 mb-1.5 whitespace-nowrap">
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
        <span className="inline-flex gap-2.5">
          {TEAMS.map((team) => (
            <ImCheckbox
              key={team}
              checked={teams[team]}
              onChange={(on) => change({ teams: { ...teams, [team]: on } })}
              label={team}
            />
          ))}
        </span>
        {log && (
          <ImCheckbox
            checked={advanced}
            onChange={setAdvanced}
            label="Advanced"
            help={NOTES.advanced}
          />
        )}
      </div>
      {showLog && (
        <div className="flex items-center gap-5 mb-1.5 pl-5 whitespace-nowrap">
          <ImCheckbox
            checked={guard}
            onChange={setGuard}
            label="Guard in mitigated"
            help={NOTES.guard}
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
            help={NOTES.recuperate}
          />
        </div>
      )}
      <ImTable
        tableId="cc-scoreboard"
        columns={columns}
        rows={rows.filter((r) => teams[r.team] && (teamTotals || r.player))}
        rowKey={({ player, team }) => (player ? aliasOf(player) : team)}
        isPinned={(row) => anchorTeamStats && !row.player}
        defaultSort={{ id: 'name', ascending: true }}
        stretch={stretchColumns}
        rowStyle={({ player, team }) => ({
          background: withAlpha(
            teamColor(match.localTeam, team),
            player ? playerRowAlpha : teamRowAlpha,
          ),
        })}
      />
    </div>
  );
};

/** The scoreboard as text, for spreadsheets. */
export const scoreboardCsv = (
  match: Match,
  shields: MatchStats['shields'] | undefined,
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
