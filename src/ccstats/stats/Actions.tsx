import { t } from '../lang';
import type {
  ActionSums,
  ActionSummary,
  KeyCasts,
  Match,
  MatchPlayer,
} from '../types';
import type { ReactNode } from 'react';
import { noSums } from '../data/timeline';
import { actionKey, actionSets, combineActions } from './actionSets';
import { actionName, GUARD, PlayerTag } from './describe';
import { getStatus, iconUrl } from './gameData';
import {
  ActionIcon,
  HelpMarker,
  Hover,
  ImCheckbox,
  ImCombo,
  ImTable,
  Lines,
  MedkitIcon,
  StatusIcon,
  type ImColumn,
} from './imgui';
import { aliasOf, findPlayer, num, pct, TEAMS } from './match';
import { npcName } from './npcs';
import { sortedTeam } from './MatchHeader';
import { getSettings, useSettings } from './settings';
import type { TabProps } from './view';

const KEY_ACTIONS: [id: number, key: keyof KeyCasts][] = [
  [29711, 'recuperate'],
  [GUARD, 'guard'],
  [29056, 'purify'],
  [29055, 'elixir'],
  [29057, 'sprint'],
];
const RADIANT_AEGIS = 29670;

const PER_GUARD_NOTE =
  'Average damage prevented by each Guard, including unused ones.\n\n' +
  'Calculated per hit from the damage that got through. Direct hits only, no ' +
  'damage over time.';
const WASTED_NOTE =
  "The Warden's Paean: didn't remove or block anything.\n" +
  'Radiant Aegis: the barrier ran out before it was used up.';
const ABSORBED_NOTE =
  `${t('Guard')}: ${t(PER_GUARD_NOTE)}\n\n` +
  t(
    'Radiant Aegis: average damage absorbed by the barrier, without the 25% ' +
      'damage reduction.',
  );

const UNKNOWN_NOTE =
  'This is calculated from discrepancies from the scoreboard and will includes DoTs, HoTs, reflected damage (e.g. Chiten), actions that land after the scoreboard calculates, sources of damage/healing that the server does not tell the client about and data missing from incomplete match recordings.\n\n' +
  'RESEARCH NOTES: \n' +
  '* Sacred Claim heals are attributed to the targeted players on the scoreboard. \n' +
  '* HoTs and DoTs will only be counted if the source player is alive. \n' +
  '* Medkits are not counted.\n' +
  '* Sole Survivor is not counted. Also will count twice per proc for HP and MP gain.\n' +
  '* Everlasting Flight heal will not have a source if the SMN dies before it expires.';

const NameWithIcon = ({
  icon,
  name,
  tip,
  color,
}: {
  icon: ReactNode;
  name: string;
  tip?: ReactNode;
  color?: string;
}) => (
  <Hover
    tip={tip}
    className="inline-flex items-center gap-1.5"
    style={{ color }}
  >
    {icon}
    {name}
  </Hover>
);

const StatusName = ({ id }: { id: number }) => (
  <NameWithIcon
    icon={<StatusIcon id={id} />}
    name={getStatus(id)?.name ?? `Status ${id}`}
    tip={`ID: ${id}`}
  />
);

const ActionLabel = ({ id }: { id: number }) => (
  <NameWithIcon
    icon={<ActionIcon id={id} />}
    name={actionName(id)}
    tip={`ID: ${id}`}
  />
);

const SummaryName = ({ row }: { row: ActionSummary }) => {
  const set = row.set === undefined ? undefined : actionSets[row.set];
  if (set) {
    const parts = set.parts.map((id) => (
      <div key={id}>
        {id < 0 ? <StatusName id={-id} /> : <ActionLabel id={id} />}
      </div>
    ));
    return (
      <NameWithIcon
        icon={<img src={iconUrl(set.icon)} alt="" width={24} height={24} />}
        name={t(set.name)}
        tip={parts}
        color={getSettings().colors.header}
      />
    );
  }
  if (row.isUnknown) {
    return (
      <span>
        {t('UNKNOWN')} <HelpMarker text={UNKNOWN_NOTE} />
      </span>
    );
  }
  if (row.isMedkit) {
    return <NameWithIcon icon={<MedkitIcon />} name={t('Medicine Kits')} />;
  }
  return row.isStatus ? (
    <StatusName id={row.id} />
  ) : (
    <ActionLabel id={row.id} />
  );
};

/** What an action did to each player it has a number for. */
const PerTarget = ({
  match,
  row,
  value,
}: {
  match: Match;
  row: ActionSummary;
  /** Undefined to leave them out. */
  value: (on: Target) => string | undefined;
}) =>
  Object.entries(row.on).map(([name, sums]) => {
    const text = value({
      ...sums,
      uses: sums.uses ?? (sums.targets || row.casts),
    });
    return (
      text !== undefined && (
        <div key={name} className="flex justify-between gap-4">
          <PlayerTag match={match} name={name} />
          <span>{text}</span>
        </div>
      )
    );
  });

type Target = ActionSums & { uses: number };
type Row = { action: ActionSummary; match: Match };
type Column = ImColumn<Row>;

const column = (
  id: string,
  header: string,
  /** Undefined if it doesn't apply. */
  value: (row: ActionSummary) => number | undefined,
  format: (value: number) => string = num,
  on?: (on: Target, row: ActionSummary) => number | undefined,
): Column => ({
  id,
  header,
  width: 65,
  sort: ({ action }) => value(action) ?? -1,
  render: ({ action, match }) => {
    const v = value(action);
    if (v === undefined) return '';
    const isPlain = !on || action.isUnknown || action.isMedkit;
    return (
      <Hover
        block
        tip={
          !isPlain && (
            <PerTarget
              match={match}
              row={action}
              value={(target) => {
                const theirs = on(target, action);
                return theirs === undefined ? undefined : format(theirs);
              }}
            />
          )
        }
      >
        {format(v)}
      </Hover>
    );
  },
});

const isNormal = ({ isMedkit, isUnknown }: ActionSummary) =>
  !isMedkit && !isUnknown;

/** A total and its average per use. */
const sumColumns = (
  key: 'damage' | 'heal' | 'mpDrain' | 'mpGain',
  label: string,
  hasTotal: (row: ActionSummary) => boolean,
  hasAverage = hasTotal,
): Column[] => [
  column(
    key,
    `Total\n${label}`,
    (row) => (hasTotal(row) ? row[key] : undefined),
    num,
    (on) => on[key] || undefined,
  ),
  column(
    `${key}PerCast`,
    `Average\n${label}`,
    (row) => (hasAverage(row) && row.casts ? row[key] / row.casts : undefined),
    num,
    (on) => (on[key] ? on[key] / on.uses : undefined),
  ),
];

const statusRate = ({ statusHits, statusMisses }: ActionSums) =>
  statusHits + statusMisses
    ? statusHits / (statusHits + statusMisses)
    : undefined;

const hidden = (columns: Column[]) =>
  columns.map((c) => ({ ...c, optional: true }));

/** In the plugin's order: actions, statuses, sets, unknown, medkits. */
const orderOf = ({ id, set, isStatus, isUnknown, isMedkit }: ActionSummary) => {
  if (set !== undefined) return 2_000_000 + set;
  if (isMedkit) return 3_000_001;
  if (isUnknown) return 3_000_000;
  return isStatus ? 1_000_000 + id : id;
};

const COLUMNS: Column[] = [
  {
    id: 'action',
    header: 'Action/Status',
    align: 'left',
    width: 200,
    fixed: true,
    stretch: true,
    sort: ({ action }) => orderOf(action),
    render: ({ action }) => <SummaryName row={action} />,
  },
  {
    ...column('casts', 'Casts', (row) =>
      row.isUnknown ? undefined : row.casts,
    ),
    width: 52,
  },
  column(
    'targets',
    'Total\nHits',
    (row) => (isNormal(row) ? row.targets : undefined),
    num,
    (on) => on.targets || undefined,
  ),
  column(
    'avgTargets',
    'Average\nHits',
    (row) => (isNormal(row) && row.casts ? row.targets / row.casts : undefined),
    (v) => num(v, 1),
    (on, row) => (on.targets ? on.targets / row.casts : undefined),
  ),
  ...sumColumns('damage', 'Damage', (row) => !row.isMedkit, isNormal),
  ...sumColumns(
    'heal',
    'Heal',
    () => true,
    (row) => !row.isUnknown,
  ),
  ...hidden(sumColumns('mpDrain', 'MP Drain', isNormal)),
  ...hidden(sumColumns('mpGain', 'MP Gain', isNormal)),
  column(
    'statusHits',
    'Status\nHits',
    (row) => (isNormal(row) && !row.isStatus ? row.statusHits : undefined),
    num,
    (on) => on.statusHits || undefined,
  ),
  column(
    'statusRate',
    'Status\nRate',
    (row) => (isNormal(row) && !row.isStatus ? statusRate(row) : undefined),
    pct,
    statusRate,
  ),
];

/** What the actions don't explain. */
const unknownOf = (
  player: MatchPlayer | undefined,
  actions: ActionSummary[],
): ActionSummary => {
  const left = (all: number | undefined, key: 'damage' | 'heal') =>
    (all ?? 0) -
    actions
      .filter((action) => !action.isMedkit)
      .reduce((sum, action) => sum + action[key], 0);
  return {
    ...noSums(),
    id: 0,
    isUnknown: true,
    casts: 0,
    on: {},
    damage: left(player?.damageDealt, 'damage'),
    heal: left(player?.hpRestored, 'heal'),
  };
};

/** Damage prevented by each Guard of a player. */
const perGuard = (
  { timeline, log }: TabProps,
  player: { name: string; world: string },
) => {
  const guards = timeline.keyCasts[aliasOf(player)]?.guard;
  if (!log || !guards) return undefined;
  return (log.shields[player.name]?.mitigatedGuard ?? 0) / guards;
};

const Header = ({
  text,
  tip,
  width = 75,
}: {
  text: string;
  tip: string;
  width?: number;
}) => (
  <th className="!text-right" style={{ width }}>
    <Hover tip={tip}>
      <Lines text={t(text)} />
    </Hover>
  </th>
);

/** Uses of Guard and other abilities that can go to waste. */
const AbilityUses = (props: TabProps) => {
  const { match, timeline, log, view } = props;
  const player = TEAMS.flatMap((team) => sortedTeam(match, team)).find(
    (p) => aliasOf(p) === view.source,
  );
  const stats = player && log?.shields[player.name];
  if (!stats) return null;
  const uses = Object.entries(stats.uses ?? {}).map(([id, [total, on]]) => ({
    id: Number(id),
    total,
    on: Object.entries(on).sort(([, a], [, b]) => b - a),
    absorbed: Number(id) === RADIANT_AEGIS ? stats.aegisAbsorbed : undefined,
  }));
  const guard = perGuard(props, player);
  const rows =
    guard === undefined
      ? uses
      : [
          {
            id: GUARD,
            total: timeline.keyCasts[view.source]?.guard ?? 0,
            on: undefined,
            absorbed: guard,
          },
          ...uses,
        ];
  if (rows.length === 0) return null;
  const hasAbsorbed = rows.some((row) => row.absorbed !== undefined);
  return (
    <table className="im-table im-borders mt-3" style={{ width: '45%' }}>
      <thead>
        <tr>
          <th>{t('Ability')}</th>
          <th className="!text-right" style={{ width: 45 }}>
            {t('Uses')}
          </th>
          {uses.length > 0 && (
            <Header text="Wasted" tip={WASTED_NOTE} width={55} />
          )}
          {hasAbsorbed && (
            <Header text={'Absorbed\nper Use'} tip={ABSORBED_NOTE} />
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, total, on, absorbed }) => (
          <tr key={id}>
            <td>
              <ActionLabel id={id} />
            </td>
            <td className="im-num">{total}</td>
            {uses.length > 0 && (
              <td className="im-num">
                <Hover
                  tip={
                    on?.length &&
                    on.map(([name, count]) => (
                      <div key={name} className="flex justify-between gap-4">
                        <PlayerTag match={match} name={name} />
                        <span>{count}</span>
                      </div>
                    ))
                  }
                >
                  {on?.reduce((sum, [, count]) => sum + count, 0)}
                </Hover>
              </td>
            )}
            {hasAbsorbed && <td className="im-num">{num(absorbed)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
};

/** Common actions of all players. */
const KeyCasts = (props: TabProps) => {
  const { match, timeline, log } = props;
  return (
    <table className="im-table im-borders" style={{ width: '65%' }}>
      <thead>
        <tr>
          <th />
          {KEY_ACTIONS.map(([id]) => (
            <th key={id} className="!text-center" style={{ width: 25 }}>
              <Hover tip={actionName(id)}>
                <ActionIcon id={id} />
              </Hover>
            </th>
          ))}
          <th className="!text-center" style={{ width: 25 }}>
            <Hover tip="Medicine Kits">
              <MedkitIcon />
            </Hover>
          </th>
          {log && <Header text={'Absorbed\nper Guard'} tip={PER_GUARD_NOTE} />}
        </tr>
      </thead>
      <tbody>
        {TEAMS.flatMap((team) => sortedTeam(match, team)).map((player) => {
          const alias = aliasOf(player);
          const casts = timeline.keyCasts[alias];
          return (
            <tr key={alias}>
              <td>
                <PlayerTag match={match} name={alias} highlight />
              </td>
              {KEY_ACTIONS.map(([id, key]) => (
                <td key={id} className="im-num">
                  {casts?.[key] ?? 0}
                </td>
              ))}
              <td className="im-num">{casts?.medkits}</td>
              {log && (
                <td className="im-num">{num(perGuard(props, player))}</td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};

const Actions = (props: TabProps) => {
  const {
    match,
    timeline,
    view: { source, combine },
    change,
  } = props;
  const players = TEAMS.flatMap((team) => sortedTeam(match, team)).map(aliasOf);
  const { stretchColumns } = useSettings();
  const npcs = new Map(
    Object.entries(timeline.npcActions ?? {}).map(([id, actions]) => [
      npcName(id),
      actions,
    ]),
  );
  const byNpc = npcs.get(source);
  const own = byNpc ?? timeline.actions[source] ?? [];
  const all = byNpc ?? [...own, unknownOf(findPlayer(match, source), own)];
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex items-center gap-2 mb-1.5">
        <ImCombo
          value={source}
          options={['ALL', ...players, ...npcs.keys()]}
          onChange={(chosen) => change({ source: chosen })}
          width="25%"
        />
        <span>{t('Source')}</span>
        <ImCheckbox
          checked={combine}
          onChange={(on) => change({ combine: on })}
          label="Combine related actions"
        />
      </div>
      <div className="overflow-auto flex-1 min-h-0">
        {source === 'ALL' ? (
          <KeyCasts {...props} />
        ) : (
          <>
            {own.length > 0 ? (
              <ImTable
                tableId="cc-actions"
                columns={COLUMNS}
                rows={(combine ? combineActions(all) : all).map((action) => ({
                  action,
                  match,
                }))}
                rowKey={({ action }) => actionKey(action)}
                stretch={stretchColumns}
                freeze
                borders
                defaultSort={{ id: 'action', ascending: true }}
              />
            ) : (
              <span className="im-disabled">{t('No actions by actor.')}</span>
            )}
            <AbilityUses {...props} />
          </>
        )}
      </div>
    </div>
  );
};

export default Actions;
