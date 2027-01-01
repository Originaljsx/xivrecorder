import { Clipboard, Film } from 'lucide-react';
import type { PvpStatsMatch, PvpStatsTimeline } from 'main/types';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { api } from '../ipc';
import ReplayTab from '../replay/ReplayTab';
import { trackPointer } from '../utils';
import Actions, { KEY_ACTIONS } from './Actions';
import { actionSets } from './actionSets';
import { useGameData } from './gameData';
import Graphs from './Graphs';
import { ImButton, ImTabBar } from './imgui';
import { useLogStats } from './log';
import { hasScores } from './match';
import MatchHeader from './MatchHeader';
import Scoreboard, { scoreboardCsv } from './Scoreboard';
import Timeline from './Timeline';
import { DEFAULT_VIEW, type View } from './view';

type Tab = 'Scoreboard' | 'Timeline' | 'Graphs' | 'Actions' | 'Replay';

/** By match id. */
const lastTabs = new Map<string, Tab>();

const useTimeline = ({ timeline, timelineId }: PvpStatsMatch) => {
  const [loaded, setLoaded] = useState<PvpStatsTimeline | null>();
  // Saved with the video before snapshots were recorded.
  const isOld = !timeline || timeline.kills.some((k) => !k.victimSnapshot);
  useEffect(() => {
    if (!isOld || !timelineId) return undefined;
    let live = true;
    api
      .getTimeline(timelineId)
      .then((result) => live && setLoaded(result))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [isOld, timelineId]);
  return loaded ?? timeline;
};

const setIds = actionSets.flatMap(({ parts }) => parts);

/** Loads the names and icons of everything in the match. */
const useMatchGameData = (
  timeline: PvpStatsTimeline | undefined,
  keyActions: number[][],
) => {
  const [actions, statuses] = useMemo(() => {
    const { limitBreaks = [], kills = [] } = timeline ?? {};
    const used = Object.values(timeline?.actions ?? {}).flat();
    const snapshots = [
      ...kills.flatMap((k) => [k.victimSnapshot, k.killerSnapshot]),
      ...limitBreaks.flatMap((lb) => [
        ...Object.values(lb.castSnapshots ?? {}),
        ...Object.values(lb.effectSnapshots ?? {}),
      ]),
    ];
    const sorted = (ids: (number | undefined)[]) =>
      [...new Set(ids)]
        .filter((id): id is number => id !== undefined && id > 0)
        .sort((a, b) => a - b);
    return [
      sorted([
        ...KEY_ACTIONS.map(([id]) => id),
        ...limitBreaks.map((lb) => lb.actionId),
        ...used.filter((a) => !a.isStatus && !a.isMedkit).map((a) => a.id),
        ...keyActions.map(([, action]) => action),
        ...setIds,
      ]),
      sorted([
        ...used.filter((a) => a.isStatus).map((a) => a.id),
        ...keyActions.map(([, , , , status]) => status),
        ...setIds.map((id) => -id),
        ...snapshots.flatMap((s) => (s?.statuses ?? []).map(([id]) => id)),
      ]),
    ] as const;
  }, [timeline, keyActions]);
  useGameData(actions, statuses);
};

const NO_ACTIONS: number[][] = [];

/** Nothing clickable may be under this. */
const APP_TITLE_BAR = 34;

type Props = {
  match: PvpStatsMatch;
  onClose: () => void;
  /** Epoch ms. Only if the recording is open behind the window. */
  onSeek?: (epoch: number) => void;
  getVideoTime?: () => number | undefined;
  onWatch?: (() => void) | undefined;
};

const MatchWindow = ({
  match,
  onClose,
  onSeek,
  getVideoTime,
  onWatch,
}: Props) => {
  const { id } = match;
  const timeline = useTimeline(match);
  const log = useLogStats(useMemo(() => [match], [match]));
  const stats = log && (log[id] ?? null);
  useMatchGameData(timeline, stats?.actions.ev ?? NO_ACTIONS);

  const [tab, setTab] = useState<Tab>(lastTabs.get(id) ?? 'Scoreboard');
  const [replayAt, setReplayAt] = useState<number>();
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const change = (changes: Partial<View>) => setView({ ...view, ...changes });

  const [collapsed, setCollapsed] = useState(false);
  const [wide, setWide] = useState(false);
  const [position, setPosition] = useState({
    x: Math.max(20, (window.innerWidth - 780) / 2),
    y: (window.innerHeight - 900) / 2,
  });
  const ref = useRef<HTMLDivElement>(null);

  const openTab = (next: Tab, at?: number) => {
    lastTabs.set(id, next);
    setTab(next);
    setReplayAt(at);
  };
  useEffect(() => {
    if (tab === 'Replay') setWide(true);
  }, [tab]);

  /** Keeps the title bar on screen, so its buttons can always be clicked. */
  const moveTo = (x: number, y: number) => {
    const width = ref.current?.offsetWidth ?? 780;
    const maxX = Math.max(0, window.innerWidth - width);
    setPosition({
      x: Math.max(0, Math.min(x, maxX)),
      y: Math.max(APP_TITLE_BAR, Math.min(y, window.innerHeight - 30)),
    });
  };
  const refit = () => moveTo(position.x, position.y);
  useLayoutEffect(refit, [collapsed, wide]);
  useEffect(() => {
    window.addEventListener('resize', refit);
    return () => window.removeEventListener('resize', refit);
  });
  useEffect(() => {
    const onKeyDown = ({ key }: KeyboardEvent) => {
      if (key === 'Escape' && !collapsed) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [collapsed, onClose]);

  const startDrag = (e: PointerEvent) => {
    if (e.target instanceof Element && e.target.closest('button')) return;
    const x = e.clientX - position.x;
    const y = e.clientY - position.y;
    trackPointer((move) => moveTo(move.clientX - x, move.clientY - y));
  };

  const tabs: Tab[] = timeline
    ? [
        'Scoreboard',
        'Timeline',
        'Graphs',
        ...(Object.keys(timeline.actions).length ? (['Actions'] as const) : []),
        'Replay',
      ]
    : ['Scoreboard', 'Replay'];

  const renderTab = () => {
    if (tab === 'Replay') {
      return (
        <ReplayTab
          match={match}
          timeline={timeline}
          log={stats}
          view={view}
          changeView={change}
          onSeek={onSeek}
          getVideoTime={getVideoTime}
          onShowVideo={() => setCollapsed(true)}
          openAt={replayAt}
          paused={collapsed}
        />
      );
    }
    const shared = { match, log: stats, view, change };
    if (tab === 'Scoreboard' || !timeline) {
      return <Scoreboard {...shared} timeline={timeline} />;
    }
    const props = { ...shared, timeline };
    if (tab === 'Graphs') return <Graphs {...props} onSeek={onSeek} />;
    if (tab === 'Actions') return <Actions {...props} />;
    return (
      <Timeline
        {...props}
        onSeek={onSeek}
        onOpenReplay={(epoch) => openTab('Replay', epoch)}
      />
    );
  };

  const fullWidth = wide ? Math.min(1280, window.innerWidth - 40) : 780;
  const size = collapsed
    ? { width: 360 }
    : {
        width: fullWidth,
        height: Math.min(900, window.innerHeight - 40),
        minWidth: 650,
        minHeight: 420,
        resize: 'both' as const,
      };

  return (
    <div
      ref={ref}
      className="im-root im-window fixed overflow-hidden"
      style={{
        ...size,
        left: position.x,
        top: position.y,
        maxWidth: '98vw',
        maxHeight: '98vh',
        zIndex: 50,
        boxShadow: '0 8px 30px rgba(0,0,0,0.6)',
      }}
    >
      <div className="im-titlebar" onPointerDown={startDrag}>
        <button
          type="button"
          className="im-titlebar-btn"
          title={collapsed ? 'Expand' : 'Collapse (keeps your place)'}
          style={{ fontSize: 9 }}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? '▶' : '▼'}
        </button>
        <span
          className="im-titlebar-title"
          onDoubleClick={() => setCollapsed(!collapsed)}
        >
          Match Details: {id}
        </span>
        <button type="button" className="im-titlebar-btn" onClick={onClose}>
          ✕
        </button>
      </div>
      <div
        className="im-window-body"
        style={{ display: collapsed ? 'none' : undefined }}
      >
        <MatchHeader match={match}>
          <ImButton
            icon
            tip="Copy CSV to clipboard"
            onClick={() =>
              void navigator.clipboard.writeText(
                scoreboardCsv(match, stats?.shields),
              )
            }
          >
            <Clipboard size={13} />
          </ImButton>
          {onWatch && (
            <ImButton icon tip="Watch recording" onClick={onWatch}>
              <Film size={13} />
            </ImButton>
          )}
        </MatchHeader>
        {hasScores(match) ? (
          <>
            <ImTabBar tabs={tabs} active={tab} onChange={openTab} />
            {renderTab()}
          </>
        ) : (
          'Post game statistics unavailable.'
        )}
      </div>
    </div>
  );
};

export default MatchWindow;
