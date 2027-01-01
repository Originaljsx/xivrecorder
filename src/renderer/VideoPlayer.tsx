import { t } from 'localisation/translations';
import {
  BarChart3,
  Clapperboard,
  Flag,
  FolderOpen,
  LoaderCircle,
  Maximize,
  Pause,
  Pencil,
  Play,
  Volume,
  Volume1,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { RendererVideo } from 'main/types';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import DeathIcon from '../../assets/icon/death.png';
import KillIcon from '../../assets/icon/swords.png';
import ClipEditor, { CLIP_EDITOR_HEIGHT } from './ClipEditor';
import { clipTime, type Range } from './clipMath';
import { Button, Slider, Tooltip } from './components/ui';
import DrawingOverlay from './DrawingOverlay';
import { api, useEvent } from './ipc';
import { player, setApp, useApp, useSettings } from './store';
import { showToast } from './toasts';
import { isTyping } from './utils';
import { useTimeline } from 'ccstats/stats/log';
import { markersOf, mmSs, startOf, type Marker, type Side } from './videos';
import { VideoCategory } from 'types/VideoCategory';

const SPEEDS = [0.25, 0.5, 1, 2];
const CONTROLS_HEIGHT = 40;
/** The frame rate of the recording isn't known. */
const FRAME = 1 / 30;

const SIDE_COLORS: Record<Side, string> = {
  own: '#facc15',
  friendly: '#38bdf8',
  enemy: '#fb7185',
  neutral: '#c084fc',
};

const markerIcon = (marker: Marker) => {
  switch (marker.kind) {
    case 'death':
      return (
        <img src={DeathIcon} className="p-px w-[13px] h-[13px] max-w-none" />
      );
    case 'kill':
      return (
        <img src={KillIcon} className="p-px w-[13px] h-[13px] max-w-none" />
      );
    case 'limitBreak': {
      const color = SIDE_COLORS[marker.side];
      const opacity = marker.ghosted ? 0.55 : 1;
      return <Zap size={12} color={color} fill={color} opacity={opacity} />;
    }
    case 'event': {
      const color = SIDE_COLORS[marker.side];
      return <Flag size={11} color={color} fill={color} />;
    }
  }
};

export type Mark = { at: number; icon: ReactNode };

type IconButtonProps = {
  tooltip: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
};

const IconButton = ({ tooltip, children, ...props }: IconButtonProps) => (
  <Tooltip content={tooltip}>
    <div>
      <Button
        variant="ghost"
        size="xs"
        className="whitespace-nowrap text-foreground-lighter text-[11px] font-semibold font-mono"
        {...props}
      >
        {children}
      </Button>
    </div>
  </Tooltip>
);

const Divider = () => (
  <div className="mx-2 h-full w-px shrink-0 bg-foreground opacity-50" />
);

const volumeIcon = (muted: boolean, volume: number) => {
  if (muted) return VolumeX;
  if (volume === 0) return Volume;
  return volume < 0.5 ? Volume1 : Volume2;
};

export type VideoPlayerRef = {
  /** Epoch ms. */
  seekTo: (epoch: number) => void;
  getTime: () => number | undefined;
};

type Props = {
  /** Up to 4, side by side. */
  videos: [RendererVideo, ...RendererVideo[]];
  onOpenMatch: () => void;
};

const VideoPlayer = forwardRef<VideoPlayerRef, Props>(
  ({ videos, onOpenMatch }, ref) => {
    const { playing, multiPlayer } = useApp();
    const settings = useSettings();
    const elements = useRef<HTMLVideoElement[]>([]);
    const box = useRef<HTMLDivElement>(null);
    const [seconds, setSeconds] = useState(player.seconds);
    const [dragging, setDragging] = useState(false);
    const [length, setLength] = useState(0);
    const [speed, setSpeed] = useState(1);
    const [volume, setVolume] = useState(player.volume);
    const [muted, setMuted] = useState(player.muted);
    const [loading, setLoading] = useState(true);
    const [clipping, setClipping] = useState(false);
    const [drawing, setDrawing] = useState(false);
    // Continues where the last viewpoint was.
    const [startAt] = useState(player.seconds);

    const [video] = videos;
    const timeline = useTimeline(video.pvpStats);
    const start = startOf(video);
    const isClip = video.category === VideoCategory.Clips;
    /** The file can start before the match does. */
    const lead = Math.max(0, length - (video.duration || length));
    const toSeconds = (epoch: number) =>
      Math.min(length, Math.max(0, (epoch - start) / 1000 + lead));

    const setPlaying = (value: boolean) => setApp({ playing: value });

    const seek = (to: number) => {
      elements.current.forEach((element) => (element.currentTime = to));
      player.seconds = to;
      setSeconds(to);
    };

    const step = (by: number) =>
      seek((elements.current[0]?.currentTime ?? 0) + by);

    const togglePlaying = () =>
      setPlaying(elements.current[0]?.paused ?? false);

    const toggleFullscreen = () =>
      void (document.fullscreenElement
        ? document.exitFullscreen()
        : box.current?.requestFullscreen());

    useImperativeHandle(ref, () => ({
      seekTo: (epoch) => start && seek(toSeconds(epoch)),
      getTime: () => {
        const at = elements.current[0]?.currentTime ?? player.seconds;
        return start ? start + (at - lead) * 1000 : undefined;
      },
    }));

    useEffect(() => {
      for (const element of elements.current) {
        element.volume = volume;
        element.playbackRate = speed;
      }
      Object.assign(player, { volume, muted });
    }, [volume, muted, speed]);

    useEffect(() => {
      if (loading) return undefined;
      if (!playing) {
        elements.current.forEach((element) => element.pause());
        return undefined;
      }
      // Fails if it's paused again right away.
      elements.current.forEach(
        (element) => void element.play().catch(() => {}),
      );
      const timer = setInterval(() => {
        player.seconds = elements.current[0]?.currentTime ?? 0;
        if (!dragging) setSeconds(player.seconds);
      }, 100);
      return () => clearInterval(timer);
    }, [playing, loading, dragging]);

    useEffect(() => {
      const jump = clipping ? 1 : 5;
      const shortcuts: Partial<Record<string, () => void>> = {
        k: togglePlaying,
        ' ': togglePlaying,
        j: () => step(-jump),
        ArrowLeft: () => step(-jump),
        l: () => step(jump),
        ArrowRight: () => step(jump),
        ',': () => step(-FRAME),
        '.': () => step(FRAME),
      };
      const onKeyDown = (event: KeyboardEvent) => {
        const shortcut = shortcuts[event.key];
        if (!shortcut || isTyping(event)) return;
        shortcut();
        if (event.key === ' ') event.preventDefault();
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    });

    useEvent('pausePlayer', () => setPlaying(false));

    // Media keys work without focus otherwise.
    useEvent('focus', (focused) => {
      const handler = focused ? null : () => {};
      navigator.mediaSession.setActionHandler('play', handler);
      navigator.mediaSession.setActionHandler('pause', handler);
    });

    const onReady = () => {
      if (elements.current.some((e) => e.readyState < 3 || e.seeking)) return;
      setLoading(false);
      setLength(Math.max(...elements.current.map((e) => e.duration)));
    };

    const onDrag = (to: number) => {
      setDragging(true);
      setSeconds(to);
      // They could get out of sync.
      if (multiPlayer) setPlaying(false);
    };

    const onDrop = (to: number) => {
      setDragging(false);
      if (multiPlayer) setLoading(true);
      seek(to);
    };

    const saveClip = ({ start: from, stop }: Range) => {
      void api.createClip(video.videoSource, from, stop - from);
      setClipping(false);
      showToast({
        title: 'Saving clip',
        description: `${clipTime(stop - from)} long. It will show up under Clips.`,
      });
    };

    const marks: Mark[] = length
      ? markersOf(video, settings, timeline).map((marker) => ({
          at: toSeconds(marker.at),
          icon: (
            <Tooltip content={marker.text}>
              <span className="inline-flex">{markerIcon(marker)}</span>
            </Tooltip>
          ),
        }))
      : [];

    const VolumeIcon = volumeIcon(muted, volume);
    const PlayIcon = playing ? Pause : Play;

    const mainControls = (
      <>
        <Button variant="ghost" size="xs" onClick={togglePlaying}>
          <PlayIcon size={20} color="white" fill="white" />
        </Button>
        <Button variant="ghost" size="xs" onClick={() => setMuted(!muted)}>
          <VolumeIcon size={20} color="white" />
        </Button>
        <Slider
          className="m-2 w-[75px] shrink-0"
          value={muted ? 0 : volume * 100}
          max={100}
          onChange={(value) => {
            setMuted(false);
            setVolume(value / 100);
          }}
        />
      </>
    );

    const controls = (
      <div className="w-full h-10 flex flex-row justify-center items-center bg-background-dark-gradient-to border border-background-dark-gradient-to px-1 py-2 rounded-br-sm">
        {mainControls}
        <Slider
          className="m-4"
          value={seconds}
          max={length}
          step={0.01}
          marks={marks}
          format={mmSs}
          onChange={onDrag}
          onCommit={onDrop}
        />
        <span className="mx-1 whitespace-nowrap text-foreground-lighter text-[11px] font-semibold font-mono">
          {mmSs(seconds)} / {mmSs(length)}
        </span>
        {!multiPlayer && (
          <>
            <Divider />
            {video.pvpStats && (
              <IconButton
                tooltip="Match Scoreboard & CCStats Detail"
                onClick={onOpenMatch}
              >
                <BarChart3 size={19} color="#38bdf8" />
              </IconButton>
            )}
            <IconButton
              tooltip={t('OpenFolderButtonTooltip')}
              onClick={() => void api.openVideoFolder(video.videoSource)}
            >
              <FolderOpen size={20} color="white" />
            </IconButton>
          </>
        )}
        <Divider />
        <IconButton
          tooltip={t('ToggleDrawingMode')}
          onClick={() => setDrawing(!drawing)}
        >
          <Pencil size={20} color={drawing ? '#bb4420' : 'white'} />
        </IconButton>
        {!isClip && (
          <IconButton
            tooltip={t(multiPlayer ? 'ClipUnavailableTooltip' : 'ClipTooltip')}
            onClick={() => setClipping(true)}
            disabled={multiPlayer || length === 0}
          >
            <Clapperboard size={20} color="white" />
          </IconButton>
        )}
        {!multiPlayer && <Divider />}
        <IconButton
          tooltip={t('PlaybackSpeedTooltip')}
          onClick={() =>
            setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1)
          }
        >
          {speed}x
        </IconButton>
        <IconButton tooltip={t('FullScreenTooltip')} onClick={toggleFullscreen}>
          <Maximize size={18} color="white" />
        </IconButton>
      </div>
    );

    const footer = clipping ? CLIP_EDITOR_HEIGHT : CONTROLS_HEIGHT;

    return (
      <div ref={box} className="w-full h-full">
        <div
          className="w-full relative"
          style={{ height: `calc(100% - ${footer}px)` }}
        >
          <div
            className={`w-full h-full ${multiPlayer ? 'grid grid-cols-2 auto-rows-fr' : ''}`}
          >
            {videos.map((v, index) => (
              <video
                key={v.videoName}
                ref={(element) => {
                  if (element) elements.current[index] = element;
                }}
                className="w-full h-full min-h-0 bg-black"
                src={`vod://xivr/${v.videoSource}#t=${startAt}`}
                preload="auto"
                muted={muted || index > 0}
                onClick={togglePlaying}
                onDoubleClick={toggleFullscreen}
                onCanPlay={onReady}
                onSeeked={onReady}
                // These arrive late, and it may have changed again since.
                onPlay={({ currentTarget }) =>
                  index === 0 && !currentTarget.paused && setPlaying(true)
                }
                onPause={({ currentTarget }) =>
                  index === 0 && currentTarget.paused && setPlaying(false)
                }
              />
            ))}
          </div>
          {drawing && <DrawingOverlay />}
          {loading && (
            <div className="absolute inset-0 z-[1] flex items-center justify-center bg-black/50">
              <LoaderCircle size={40} className="animate-spin" />
            </div>
          )}
        </div>
        {clipping ? (
          <ClipEditor
            getVideo={() => elements.current[0] ?? null}
            path={video.videoSource}
            duration={length}
            initial={elements.current[0]?.currentTime ?? seconds}
            marks={marks}
            playing={playing}
            setPlaying={setPlaying}
            onSave={saveClip}
            onCancel={() => setClipping(false)}
            controls={mainControls}
          />
        ) : (
          controls
        )}
      </div>
    );
  },
);
VideoPlayer.displayName = 'VideoPlayer';

export default VideoPlayer;
