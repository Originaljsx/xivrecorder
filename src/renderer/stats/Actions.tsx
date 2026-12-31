import type { PvpStatsActionSummary, PvpStatsKeyCasts } from 'main/types';
import type { ReactNode } from 'react';
import { actionKey, actionSets, combineActions } from './actionSets';
import { actionName, GUARD, PlayerTag } from './describe';
import { getStatus, iconUrl } from './gameData';
import {
  ActionIcon,
  Hover,
  ImCheckbox,
  ImCombo,
  ImTable,
  Lines,
  MedkitIcon,
  StatusIcon,
  type ImColumn,
} from './imgui';
import { aliasOf, CC, num, pct, TEAMS } from './match';
import { sortedTeam } from './MatchHeader';
import type { TabProps } from './view';

export const KEY_ACTIONS: [id: number, key: keyof PvpStatsKeyCasts][] = [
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
  'damage over time. From your IINACT log.';
const WASTED_NOTE =
  "The Warden's Paean: didn't remove or block anything.\n" +
  'Radiant Aegis: the barrier ran out before it was used up.';
const ABSORBED_NOTE =
  `Guard: ${PER_GUARD_NOTE}\n\n` +
  'Radiant Aegis: average damage absorbed by the barrier, without the 25% ' +
  'damage reduction.';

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

const SummaryName = ({ row }: { row: PvpStatsActionSummary }) => {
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
        name={set.name}
        tip={parts}
        color={CC.yellow}
      />
    );
  }
  if (row.isMedkit) {
    return <NameWithIcon icon={<MedkitIcon />} name="Medicine Kits" />;
  }
  return row.isStatus ? (
    <StatusName id={row.id} />
  ) : (
    <ActionLabel id={row.id} />
  );
};

type Column = ImColumn<PvpStatsActionSummary>;

const column = (
  id: string,
  header: string,
  /** Undefined if it doesn't apply. */
  value: (row: PvpStatsActionSummary) => number | undefined,
  format: (value: number) => string = num,
): Column => ({
  id,
  header,
  width: 65,
  sort: (row) => value(row) ?? -1,
  render: (row) => {
    const v = value(row);
    return v === undefined ? '' : format(v);
  },
});

const hits = (row: PvpStatsActionSummary, key: 'targets' | 'damage') =>
  row.isMedkit ? undefined : row[key];

const perCast = (row: PvpStatsActionSummary, amount: number | undefined) =>
  row.casts && amount !== undefined ? amount / row.casts : undefined;

const statusTries = ({ statusHits, statusMisses }: PvpStatsActionSummary) =>
  statusHits + statusMisses;

const COLUMNS: Column[] = [
  {
    id: 'action',
    header: 'Action/Status',
    align: 'left',
    width: 200,
    fixed: true,
    stretch: true,
    sort: (row) => row.id,
    render: (row) => <SummaryName row={row} />,
  },
  { ...column('casts', 'Casts', (row) => row.casts), width: 52 },
  column('targets', 'Total\nHits', (row) => hits(row, 'targets')),
  column(
    'avgTargets',
    'Average\nHits',
    (row) => perCast(row, hits(row, 'targets')),
    (v) => num(v, 1),
  ),
  column('damage', 'Total\nDamage', (row) => hits(row, 'damage')),
  column('avgDamage', 'Average\nDamage', (row) =>
    perCast(row, hits(row, 'damage')),
  ),
  column('heal', 'Total\nHeal', (row) => row.heal),
  column('avgHeal', 'Average\nHeal', (row) => perCast(row, row.heal)),
  column('statusHits', 'Status\nHits', (row) =>
    row.isMedkit || row.isStatus ? undefined : row.statusHits,
  ),
  column(
    'statusRate',
    'Status\nRate',
    (row) =>
      row.isMedkit || row.isStatus || !statusTries(row)
        ? undefined
        : row.statusHits / statusTries(row),
    pct,
  ),
];

/** Damage prevented by each Guard of a player. */
const perGuard = (
  { timeline, log }: TabProps,
  player: { name: string; world: string },
) => {
  const guards = timeline.keyCasts[aliasOf(player)]?.guard;
  if (!log || !guards) return undefined;
  return (log.shields[player.name]?.mitigatedGuard ?? 0) / guards;
};

const Header = ({ text, tip }: { text: string; tip: string }) => (
  <th className="!text-right" style={{ width: 75 }}>
    <Hover tip={tip}>
      <Lines text={text} />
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
          <th>Ability</th>
          <th className="!text-right" style={{ width: 50 }}>
            Uses
          </th>
          {uses.length > 0 && <Header text="Wasted" tip={WASTED_NOTE} />}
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
            <th key={id} className="!text-center" style={{ width: 32 }}>
              <Hover tip={actionName(id)}>
                <ActionIcon id={id} />
              </Hover>
            </th>
          ))}
          <th className="!text-center" style={{ width: 32 }}>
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
                  {casts?.[key]}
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
  const own = timeline.actions[source] ?? [];
  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex items-center gap-2 mb-1.5">
        <ImCombo
          value={source}
          options={['ALL', ...players]}
          onChange={(chosen) => change({ source: chosen })}
          width="25%"
        />
        <span>Source</span>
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
                rows={combine ? combineActions(own) : own}
                rowKey={actionKey}
                borders
                defaultSort={{ id: 'casts', ascending: false }}
              />
            ) : (
              <span className="im-disabled">No actions by actor.</span>
            )}
            <AbilityUses {...props} />
          </>
        )}
      </div>
    </div>
  );
};

export default Actions;
