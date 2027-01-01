/** Timeline under the player list. Follows the replay until it's scrolled. */
import { memo, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { t as tr } from '../lang';
import { ShortNames } from '../stats/describe';
import { ImButton } from '../stats/imgui';
import { CC } from '../stats/match';
import { useSettings } from '../stats/settings';
import { EventText, filteredEvents, FilterButton } from '../stats/Timeline';
import type { TabProps } from '../stats/view';
import { matchClock, type ReplayModel } from './model';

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
  }) => {
    const { localPlayer } = useSettings().colors;
    return (
      <div
        className={`flex cursor-pointer gap-1.5 border-0 border-l-2 border-solid px-1 py-0.5 leading-5 hover:bg-white/10 ${when === 0 ? 'bg-white/20' : ''} ${when > 0 ? 'opacity-50' : ''}`}
        style={{ borderColor: when === 0 ? localPlayer : 'transparent' }}
        title={tr('Show this moment in the replay')}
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
    );
  },
);

const MiniTimeline = ({
  model,
  t,
  match,
  timeline,
  log,
  view,
  change,
  onSeek,
  isAway,
  setAway,
}: TabProps & {
  model: ReplayModel;
  t: number;
  onSeek: (t: number) => void;
  /** Set while someone looks at another part of the list. It stays there then. */
  isAway: boolean;
  setAway: (isAway: boolean) => void;
}) => {
  const rows = useMemo(
    () =>
      filteredEvents({ match, timeline, log, view }).map((event) => ({
        t: event.t + model.offset,
        text: (
          <EventText match={match} event={event} onImpact={view.onImpact} />
        ),
      })),
    [model, match, timeline, log, view],
  );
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
    <div className="mini-timeline min-h-0 flex-1 overflow-hidden">
      <div className="flex h-full flex-col gap-1">
        <div className="flex shrink-0 items-center justify-between">
          {tr('Timeline')}
          <FilterButton timeline={timeline} view={view} change={change} />
        </div>
        <div className="relative min-h-0 flex-1">
          <ShortNames.Provider value>
            <div
              ref={list}
              className="im-child absolute inset-0 scroll-smooth !p-0"
              onWheel={() => setAway(true)}
              onPointerDown={(e) =>
                e.target === e.currentTarget && setAway(true)
              }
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
            <div
              className="absolute inset-x-1 top-1"
              style={{ color: CC.grey }}
            >
              {tr('No events match these filters.')}
            </div>
          )}
          {isAway && (
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap">
              <div className="flex bg-black">
                <ImButton onClick={() => setAway(false)}>
                  {tr('Back to {0}', matchClock(model, t))}
                </ImButton>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MiniTimeline;
