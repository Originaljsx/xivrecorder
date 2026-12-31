/** Knockouts and limit breaks, and everything the selected player does. */
import { useMemo, type ReactNode } from 'react';
import { CC } from '../stats/match';
import { DAMAGE, HEAL, shortNumber } from './draw';
import { matchClock, type Actor, type ReplayModel } from './model';

const ROWS = 40;
/** Targets listed for an action. */
const TARGETS = 4;

const Name = ({
  actor,
  fallback = 'Unknown',
}: {
  actor: Actor | undefined;
  fallback?: string;
}) => {
  if (!actor) return <span style={{ color: CC.grey }}>{fallback}</span>;
  const color = actor.isLocal ? CC.yellow : actor.textColor;
  return <span style={{ color }}>{actor.name}</span>;
};

const Row = ({
  clock,
  onClick,
  children,
}: {
  clock: string;
  onClick: () => void;
  children: ReactNode;
}) => (
  <div
    className="im-row-hover cursor-pointer px-0.5 py-px leading-4"
    onClick={onClick}
  >
    <span className="tabular-nums" style={{ color: CC.grey }}>
      {clock}
    </span>{' '}
    {children}
  </div>
);

type Entry =
  | { kind: 'knockout'; t: number; event: ReplayModel['deaths'][number] }
  | { kind: 'action'; t: number; event: ReplayModel['actions'][number] };

const entriesOf = (
  { deaths, actions }: ReplayModel,
  selected: number | undefined,
  limitBreaks: Set<number>,
): Entry[] =>
  [
    ...deaths.map(
      (event) => ({ kind: 'knockout', t: event.t, event }) as const,
    ),
    ...actions
      .filter(({ s, id, g }) => {
        if (limitBreaks.has(id)) return true;
        return g.some(
          ([target, , kind]) => kind && (s === selected || target === selected),
        );
      })
      .map((event) => ({ kind: 'action', t: event.t, event }) as const),
  ].sort((a, b) => a.t - b.t);

const Feed = ({
  model,
  t,
  selected,
  limitBreaks,
  onSeek,
}: {
  model: ReplayModel;
  t: number;
  selected: Actor | undefined;
  /** Action ids. */
  limitBreaks: Set<number>;
  onSeek: (t: number) => void;
}) => {
  const { actors } = model;
  const index = selected?.index;
  const entries = useMemo(
    () => entriesOf(model, index, limitBreaks),
    [model, index, limitBreaks],
  );
  const shown = entries.filter((entry) => entry.t <= t).slice(-ROWS);

  const describe = (entry: Entry) => {
    const { event } = entry;
    const by = actors[event.s];
    if (entry.kind === 'knockout') {
      const killer = actors[entry.event.g];
      return (
        <>
          <Name actor={by} /> <span style={{ color: DAMAGE }}>knocked out</span>
          {killer && (
            <>
              {' '}
              by <Name actor={killer} />
            </>
          )}
        </>
      );
    }
    const { id, n: name, g } = entry.event;
    const isLimitBreak = limitBreaks.has(id);
    const hits = g.filter(
      ([target, , kind]) =>
        kind && (isLimitBreak || by === selected || target === index),
    );
    return (
      <>
        <Name actor={by} fallback="Something" />{' '}
        <span style={{ color: isLimitBreak ? CC.yellow : CC.white }}>
          {name}
        </span>
        {hits.slice(0, TARGETS).map(([target = -1, amount = 0, kind]) => (
          <span key={target}>
            {' → '}
            <Name actor={actors[target]} />{' '}
            <span style={{ color: kind === 1 ? DAMAGE : HEAL }}>
              {kind === 2 && '+'}
              {shortNumber(amount)}
            </span>
          </span>
        ))}
        {hits.length > TARGETS && ` +${hits.length - TARGETS} more`}
      </>
    );
  };

  return (
    <div className="im-child min-h-[60px] flex-1 p-1">
      {shown.length === 0 && (
        <span style={{ color: CC.grey }}>
          {selected
            ? 'Nothing yet.'
            : 'Knockouts and limit breaks show here. Select a player to see their actions.'}
        </span>
      )}
      {shown.toReversed().map((entry) => (
        <Row
          key={`${entry.kind} ${entries.indexOf(entry)}`}
          clock={matchClock(model, entry.t)}
          onClick={() => onSeek(entry.t - 1500)}
        >
          {describe(entry)}
        </Row>
      ))}
    </div>
  );
};

export default Feed;
