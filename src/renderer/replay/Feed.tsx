/** Timeline under the player list. Follows the replay. */
import type { CCLogStats, PvpStatsMatch, PvpStatsTimeline } from 'main/types';
import { memo, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { ShortNames } from '../stats/describe';
import { ImButton } from '../stats/imgui';
import { CC, shortName } from '../stats/match';
import { EventText, filteredEvents, FilterButton } from '../stats/Timeline';
import type { View } from '../stats/view';
import { DAMAGE, HEAL, shortNumber } from './draw';
import { matchClock, type Actor, type ReplayModel } from './model';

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
  return <span style={{ color }}>{shortName(actor.name)}</span>;
};

/** Before the current event, for it and after it. */
const ROW_STYLES = [
  'border-transparent',
  'border-[#ffff66] bg-white/10',
  'border-transparent opacity-50',
];

const Row = memo(
  ({
    clock,
    when,
    t,
    onSeek,
    children,
  }: {
    clock: string;
    /** -1 before the current event, 0 for it and 1 after it. */
    when: number;
    t: number;
    onSeek: (t: number) => void;
    children: ReactNode;
  }) => (
    <div
      className={`im-row-hover flex cursor-pointer gap-1.5 border-0 border-l-2 border-solid px-1 py-0.5 leading-[18px] ${ROW_STYLES[when + 1]}`}
      title="Show this moment in the replay"
      onClick={() => onSeek(t)}
    >
      <span
        className="w-[30px] shrink-0 text-right tabular-nums"
        style={{ color: CC.grey }}
      >
        {clock}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  ),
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

const Description = ({
  entry,
  actors,
  index,
  limitBreaks,
}: {
  entry: Entry;
  actors: Actor[];
  /** The selected player's. */
  index: number | undefined;
  limitBreaks: Set<number>;
}) => {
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
      kind && (isLimitBreak || event.s === index || target === index),
  );
  return (
    <>
      <Name actor={by} fallback="Something" />{' '}
      <span style={{ color: isLimitBreak ? CC.yellow : CC.white }}>{name}</span>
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

type Props = {
  model: ReplayModel;
  t: number;
  selected: Actor | undefined;
  /** Action ids. */
  limitBreaks: Set<number>;
  match: PvpStatsMatch;
  timeline: PvpStatsTimeline | undefined;
  log: CCLogStats | null | undefined;
  view: View;
  change: (changes: Partial<View>) => void;
  onSeek: (t: number) => void;
  /** Set while someone looks at another part of the list. It stays there then. */
  isAway: boolean;
  setAway: (isAway: boolean) => void;
};

/** The Timeline tab's events, or those of the selected player. */
const useRows = ({
  model,
  selected,
  limitBreaks,
  match,
  timeline,
  log,
  view,
}: Props) => {
  const index = selected?.index;
  return useMemo(() => {
    if (timeline && index === undefined) {
      return filteredEvents({ match, timeline, log, view }).map((event) => ({
        t: event.t + model.offset,
        text: (
          <EventText match={match} event={event} onImpact={view.onImpact} />
        ),
      }));
    }
    return entriesOf(model, index, limitBreaks).map((entry) => ({
      t: entry.t,
      text: (
        <Description
          entry={entry}
          actors={model.actors}
          index={index}
          limitBreaks={limitBreaks}
        />
      ),
    }));
  }, [model, index, limitBreaks, match, timeline, log, view]);
};

const Feed = (props: Props) => {
  const { model, t, selected, timeline, view, change } = props;
  const { onSeek, isAway, setAway } = props;
  const hasFilters = timeline && !selected;
  const rows = useRows(props);
  const now = rows.findLastIndex((row) => row.t <= t);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isAway || !list.current) return;
    const { children, clientHeight } = list.current;
    const row = children.item(Math.max(0, now));
    if (!(row instanceof HTMLElement)) return;
    list.current.scrollTop =
      row.offsetTop - (clientHeight - row.offsetHeight) / 2;
  }, [now, isAway, rows]);

  return (
    <>
      {hasFilters && (
        <div className="flex items-center justify-between">
          Timeline
          <FilterButton timeline={timeline} view={view} change={change} />
        </div>
      )}
      <div className="relative min-h-[60px] flex-1">
        <ShortNames.Provider value>
          <div
            ref={list}
            className="im-child absolute inset-0 scroll-smooth"
            onWheel={() => setAway(true)}
            onPointerDown={(e) => e.target === e.currentTarget && setAway(true)}
          >
            {rows.map((row, i) => (
              <Row
                key={i}
                clock={matchClock(model, row.t)}
                when={Math.sign(i - now)}
                t={row.t}
                onSeek={onSeek}
              >
                {row.text}
              </Row>
            ))}
          </div>
        </ShortNames.Provider>
        {rows.length === 0 && (
          <div className="absolute inset-x-1 top-1" style={{ color: CC.grey }}>
            {hasFilters
              ? 'No events match these filters.'
              : 'Select a player to see their actions.'}
          </div>
        )}
        {isAway && (
          <div className="absolute inset-x-0 bottom-2 flex justify-center">
            <ImButton onClick={() => setAway(false)}>
              Back to {matchClock(model, t)}
            </ImButton>
          </div>
        )}
      </div>
    </>
  );
};

export default Feed;
