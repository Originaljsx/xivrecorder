import { t } from '../lang';
import { faCopy } from '@fortawesome/free-solid-svg-icons/faCopy';
import { faFilm } from '@fortawesome/free-solid-svg-icons/faFilm';
import { faStar } from '@fortawesome/free-solid-svg-icons/faStar';
import { faTags } from '@fortawesome/free-solid-svg-icons/faTags';
import FaIcon from './FaIcon';
import FloatingWindow, { type Size } from './FloatingWindow';
import { TagsPopup } from './TagsPopup';
import type { Match } from '../types';
import { useCallback, useMemo, useState } from 'react';
import { api } from '../api';
import ReplayTab from '../replay/ReplayTab';
import Actions from './Actions';
import Graphs from './Graphs';
import { ImButton, ImTabBar } from './imgui';
import { useLogStats, useTimeline } from './log';
import { hasScores } from './match';
import MatchHeader from './MatchHeader';
import { useSettings } from './settings';
import Scoreboard, { scoreboardCsv } from './Scoreboard';
import Timeline from './Timeline';
import { DEFAULT_VIEW, type Video, type View } from './view';

type Tab = 'Scoreboard' | 'Timeline' | 'Graphs' | 'Actions' | 'Replay';

/** By match id. */
const lastTabs = new Map<string, Tab>();

/** Made for 20 more with the rank. */
const SIZES: Record<Exclude<Tab, 'Scoreboard'>, Size> = {
  Timeline: { width: 700, height: 680 },
  Graphs: { width: 975, height: 900 },
  Replay: { width: 900, height: 900 },
  Actions: { width: 975, height: 900 },
};
const withHeight = (sizes: typeof SIZES, extra: number) => {
  const taller = ({ width, height }: Size) => ({
    width,
    height: height + extra,
  });
  return {
    Timeline: taller(sizes.Timeline),
    Graphs: taller(sizes.Graphs),
    Replay: sizes.Replay,
    Actions: taller(sizes.Actions),
  };
};
const MIN_SIZE = { width: 650, height: 620 };

type Props = {
  match: Match;
  /** Windows below this one. */
  layer: number;
  isOnTop: boolean;
  onFocus: (match: Match) => void;
  onClose: (id: string) => void;
  /** Plays the recording, if there's one. */
  onWatch?: (() => void) | undefined;
  /** If it's already open behind the window. */
  video?: Video | undefined;
};

const MatchWindow = ({
  match,
  layer,
  isOnTop,
  onFocus,
  onClose,
  onWatch,
  video,
}: Props) => {
  const { id } = match;
  const { favorite } = useSettings().colors;
  const timeline = useTimeline(match);
  const log = useLogStats(useMemo(() => [match], [match]));
  const stats = log && (log[id] ?? null);
  const close = useCallback(() => onClose(id), [id, onClose]);

  const [tab, setTab] = useState<Tab>(lastTabs.get(id) ?? 'Scoreboard');
  const [replayAt, setReplayAt] = useState<number>();
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const change = (changes: Partial<View>) => setView({ ...view, ...changes });

  const [tagsAt, setTagsAt] = useState<{ x: number; y: number }>();
  const closeTags = useCallback(() => setTagsAt(undefined), []);
  const [collapsed, setCollapsed] = useState(false);
  /** The scoreboard is as wide as its columns until it's resized. */
  const [sizes, setSizes] = useState<Partial<Record<Tab, Size>>>(() =>
    match.matchType === 'Ranked' ? withHeight(SIZES, 20) : SIZES,
  );

  const openTab = (next: Tab, at?: number) => {
    lastTabs.set(id, next);
    setTab(next);
    setReplayAt(at);
  };

  const tabs: Tab[] = timeline
    ? [
        'Scoreboard',
        'Timeline',
        'Graphs',
        'Replay',
        ...(Object.keys(timeline.actions).length ? (['Actions'] as const) : []),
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
          openAt={replayAt}
          video={video}
          onShowVideo={() => setCollapsed(true)}
          paused={collapsed}
        />
      );
    }
    const shared = { match, log: stats, view, change };
    if (tab === 'Scoreboard' || !timeline) {
      return <Scoreboard {...shared} />;
    }
    const props = { ...shared, timeline };
    if (tab === 'Graphs') return <Graphs {...props} onSeek={video?.seekTo} />;
    if (tab === 'Actions') return <Actions {...props} />;
    return (
      <Timeline
        {...props}
        onSeek={video?.seekTo}
        onOpenReplay={(epoch) => openTab('Replay', epoch)}
      />
    );
  };

  return (
    <FloatingWindow
      title={`${t('Match Details')}: ${id}`}
      size={sizes[tab]}
      minSize={MIN_SIZE}
      layer={layer}
      isOnTop={isOnTop}
      onFocus={() => onFocus(match)}
      onClose={close}
      onResize={(size) => setSizes({ ...sizes, [tab]: size })}
      collapsed={collapsed}
      onCollapse={setCollapsed}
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
          <FaIcon icon={faCopy.icon} />
        </ImButton>
        {onWatch && (
          <ImButton icon tip="Watch recording" onClick={onWatch}>
            <FaIcon icon={faFilm.icon} />
          </ImButton>
        )}
        {!match.plugin?.isAlone && (
          <>
            <ImButton
              icon
              tip="Favorite match"
              style={{ color: match.isBookmarked ? favorite : undefined }}
              onClick={() =>
                void api.updateMatches([id], ({ isBookmarked }) => ({
                  isBookmarked: !isBookmarked,
                }))
              }
            >
              <FaIcon icon={faStar.icon} />
            </ImButton>
            <ImButton
              icon
              tip="Set tags"
              style={{ color: match.tags ? favorite : undefined }}
              onClick={({ clientX: x, clientY: y }) => setTagsAt({ x, y })}
            >
              <FaIcon icon={faTags.icon} />
            </ImButton>
          </>
        )}
        {tagsAt && <TagsPopup match={match} at={tagsAt} onClose={closeTags} />}
      </MatchHeader>
      {hasScores(match) ? (
        <>
          <ImTabBar tabs={tabs} active={tab} onChange={openTab} />
          {renderTab()}
        </>
      ) : (
        t('Post game statistics unavailable.')
      )}
    </FloatingWindow>
  );
};

export default MatchWindow;
