import { Minus, Play, Plus, Scan } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  clipTime,
  framesOf,
  moveEdge,
  setEdge,
  tickStep,
  viewAround,
  viewOfClip,
  zoomView,
  type Range,
} from './clipMath';
import { Button } from './components/ui';
import { api } from './ipc';
import { getSettings } from './store';
import { isTyping, trackPointer } from './utils';
import type { Mark } from './VideoPlayer';
import { mmSs } from './videos';

export const CLIP_EDITOR_HEIGHT = 208;

/** Seconds played by "First 2s" and "Last 2s". */
const SNIPPET = 2;
const TRACK_HEIGHT = 72;

type Edge = keyof Range;

const EDGES = {
  start: {
    color: '#22c55e',
    title: 'STARTS HERE',
    label: 'Clip start',
    verb: 'Start',
    key: 'I',
    snippet: 'First',
  },
  stop: {
    color: '#f43f5e',
    title: 'ENDS HERE',
    label: 'Clip end',
    verb: 'End',
    key: 'O',
    snippet: 'Last',
  },
} as const;

type GetVideo = () => HTMLVideoElement | null;

/**
 * Seeking again before the last seek has finished freezes the video, so wait
 * and then go to the latest position.
 */
const useSeek = (getVideo: GetVideo) => {
  const wanted = useRef<number | null>(null);
  return (to: number) => {
    const go = () => {
      const video = getVideo();
      if (video?.seeking) {
        video.addEventListener('seeked', go, { once: true });
        return;
      }
      if (video && wanted.current !== null) video.currentTime = wanted.current;
      wanted.current = null;
    };
    const waiting = wanted.current !== null;
    wanted.current = to;
    if (!waiting) go();
  };
};

type EdgeFrameProps = {
  src: string;
  at: number;
  /** Reports the timestamp of the frame shown. */
  onFrame: (stamp: number) => void;
};

/** Preview of the first or last frame. */
const EdgeFrame = ({ src, at, onFrame }: EdgeFrameProps) => {
  const ref = useRef<HTMLVideoElement>(null);
  const seek = useSeek(() => ref.current);
  useEffect(() => seek(at), [at]);
  useEffect(() => {
    const video = ref.current;
    if (!video) return undefined;
    let id = 0;
    const watch = () => {
      id = video.requestVideoFrameCallback((_now, shown) => {
        onFrame(shown.mediaTime);
        watch();
      });
    };
    watch();
    return () => video.cancelVideoFrameCallback(id);
  }, []);
  return (
    <video
      ref={ref}
      src={src}
      muted
      preload="auto"
      className="h-[90px] w-[160px] bg-black object-contain"
    />
  );
};

type WaveformProps = {
  path: string;
  width: number;
  view: Range;
  clip: Range;
  duration: number;
};

/** Brighter inside the clip. */
const Waveform = ({ path, width, view, clip, duration }: WaveformProps) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<Uint8Array | null>(null);

  useEffect(() => {
    api.getWaveform(path).then(setPeaks, () => {});
  }, [path]);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const ratio = window.devicePixelRatio;
    element.width = Math.round(width * ratio);
    element.height = Math.round(TRACK_HEIGHT * ratio);
    if (!peaks?.length) return;
    ctx.scale(ratio, ratio);
    const perSecond = peaks.length / duration;
    const bars = Math.floor(width / 3);
    const length = (view.stop - view.start) / bars;
    for (let i = 0; i < bars; i++) {
      const from = view.start + i * length;
      const first = Math.floor(from * perSecond);
      const last = Math.max(first + 1, (from + length) * perSecond);
      const level = Math.max(0, ...peaks.subarray(first, last));
      const h = Math.max(1, Math.sqrt(level / 255) * (TRACK_HEIGHT - 12));
      const inside = from >= clip.start && from < clip.stop;
      ctx.fillStyle = inside ? '#e5e7eb' : '#5b5b5b';
      ctx.fillRect(i * 3, (TRACK_HEIGHT - h) / 2, 2, h);
    }
  }, [peaks, width, view, clip, duration]);

  return (
    <canvas
      ref={canvas}
      className="absolute inset-0"
      style={{ width: '100%', height: TRACK_HEIGHT }}
    />
  );
};

type SmallButtonProps = {
  title: string;
  onClick: () => void;
  children: ReactNode;
};

const SmallButton = (props: SmallButtonProps) => (
  <Button
    variant="secondary"
    size="xs"
    className="h-6 flex-1 px-0 text-[11px]"
    {...props}
  />
);

type Props = {
  getVideo: GetVideo;
  path: string;
  duration: number;
  /** Playback time when the editor opens. */
  initial: number;
  marks: Mark[];
  playing: boolean;
  setPlaying: (playing: boolean) => void;
  controls: ReactNode;
  onSave: (clip: Range) => void;
  onCancel: () => void;
};

const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;

const ClipEditor = ({
  getVideo,
  path,
  duration,
  initial,
  marks,
  playing,
  setPlaying,
  controls,
  onSave,
  onCancel,
}: Props) => {
  const frame = 1 / (getSettings().obsFPS || 60);
  const [clip, setClip] = useState<Range>({
    start: Math.max(0, initial - 15),
    stop: Math.min(duration, initial + 15),
  });
  const [view, setView] = useState(() => viewOfClip(clip, duration));
  const [head, setHead] = useState(initial);
  const [width, setWidth] = useState(0);

  const track = useRef<HTMLDivElement>(null);
  // For listeners that outlive a render.
  const latest = useRef({ clip, view, head });
  latest.current = { clip, view, head };

  /** Null to keep playing past the end of the clip. */
  const stopAt = useRef<number | null>(null);
  const dragging = useRef(false);
  /** Timestamps of the previewed frames. */
  const shown = useRef<Partial<Range>>({});
  const seek = useSeek(getVideo);

  const lastFrame = (c: Range) => Math.max(c.start, c.stop - frame);

  const showAt = (time: number) => {
    const to = Math.max(0, Math.min(duration - frame, time));
    setHead(to);
    seek(to);
  };

  const pause = () => {
    getVideo()?.pause();
    setPlaying(false);
  };

  useEffect(() => {
    if (!track.current) return undefined;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry?.contentRect.width ?? 0),
    );
    observer.observe(track.current);
    return () => observer.disconnect();
  }, []);

  // Stop playback on the last frame of the clip.
  useEffect(() => {
    const video = getVideo();
    if (!video) return undefined;
    let id = 0;
    const follow = () => {
      id = requestAnimationFrame(follow);
      if (video.paused) return;
      const at = video.currentTime;
      const end = stopAt.current;
      if (end === null || video.seeking || at < end - frame / 2) {
        setHead(at);
        return;
      }
      stopAt.current = null;
      pause();
      showAt(end - frame);
    };
    const onPlay = () => {
      if (stopAt.current !== null) return;
      const { start, stop } = latest.current.clip;
      const at = latest.current.head;
      if (at > stop + frame) return; // Watching past the end of the clip.
      if (at >= stop - frame * 1.5) video.currentTime = start;
      stopAt.current = stop;
    };
    const onPause = () => {
      stopAt.current = null;
    };
    // Seeks from elsewhere, e.g. arrow keys or the match window.
    const onSeeked = () => {
      if (video.paused && !dragging.current) setHead(video.currentTime);
    };
    follow();
    if (!video.paused) onPlay();
    const listeners = new AbortController();
    const { signal } = listeners;
    video.addEventListener('play', onPlay, { signal });
    video.addEventListener('pause', onPause, { signal });
    video.addEventListener('seeked', onSeeked, { signal });
    return () => {
      cancelAnimationFrame(id);
      listeners.abort();
    };
  }, []);

  const playFrom = (from: number, until: number) => {
    const video = getVideo();
    if (!video) return;
    stopAt.current = until;
    video.currentTime = from;
    setHead(from);
    setPlaying(true);
  };

  const change = (next: Range, edge: Edge) => {
    setClip(next);
    showAt(edge === 'start' ? next.start : lastFrame(next));
  };

  const span = view.stop - view.start;
  const inView = (time: number) => time >= view.start && time <= view.stop;
  const left = (time: number) => percent(time - view.start, span);

  const nudge = (edge: Edge, by: number) => {
    pause();
    const next = moveEdge(clip, edge, clip[edge] + by, duration);
    change(next, edge);
    if (!inView(next[edge])) setView(viewAround(next[edge], span, duration));
  };

  const setHere = (edge: Edge) =>
    // Keep the previewed frame inside the clip.
    setClip(
      setEdge(clip, edge, head + (edge === 'stop' ? frame : 0), duration),
    );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event)) {
        return;
      }
      if (event.key === 'i') setHere('start');
      if (event.key === 'o') setHere('stop');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const drag = (event: ReactPointerEvent, what: Edge | 'head') => {
    if (!track.current || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const box = track.current.getBoundingClientRect();
    pause();
    dragging.current = true;

    let x = event.clientX;
    const timeAt = () => {
      const { start, stop } = latest.current.view;
      const along = Math.max(0, Math.min(1, (x - box.left) / box.width));
      return start + along * (stop - start);
    };
    // Keep the offset between the pointer and the edge.
    const offset = what === 'head' ? 0 : clip[what] - timeAt();
    const apply = () => {
      const to = timeAt() + offset;
      if (what === 'head') showAt(to);
      else change(moveEdge(latest.current.clip, what, to, duration), what);
    };
    if (what === 'head') apply();

    // Scroll while dragging past the sides.
    const scroll = setInterval(() => {
      const over = Math.min(0, x - box.left) + Math.max(0, x - box.right);
      if (over === 0) return;
      const by = Math.max(-1, Math.min(1, over / 80)) * span * 0.05;
      const middle = latest.current.view.start + span / 2;
      latest.current.view = viewAround(middle + by, span, duration);
      setView(latest.current.view);
      apply();
    }, 50);

    trackPointer(
      (move) => {
        x = move.clientX;
        apply();
      },
      () => {
        clearInterval(scroll);
        dragging.current = false;
        if (what === 'head' && playing) setPlaying(true);
      },
    );
  };

  const pan = (event: ReactPointerEvent) => {
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const lookAt = ({ clientX }: { clientX: number }) =>
      setView(
        viewAround(
          ((clientX - box.left) / box.width) * duration,
          span,
          duration,
        ),
      );
    lookAt(event);
    trackPointer(lookAt);
  };

  const zoom = (factor: number, at = view.start + span / 2) =>
    setView(zoomView(view, factor, at, duration));

  const step = tickStep(span, Math.max(3, width / 80));
  const firstTick = Math.ceil(view.start / step);
  const ticks = Array.from(
    { length: Math.floor(view.stop / step) - firstTick + 1 },
    (_, i) => (firstTick + i) * step,
  );

  const onStartFrame = useCallback(
    (stamp: number) => void (shown.current.start = stamp),
    [],
  );
  const onStopFrame = useCallback(
    (stamp: number) => void (shown.current.stop = stamp),
    [],
  );

  const edgeControls = (edge: Edge) => {
    const { color, title, verb, key, snippet } = EDGES[edge];
    const isStart = edge === 'start';
    const from = isStart
      ? clip.start
      : Math.max(clip.start, clip.stop - SNIPPET);
    return (
      <div className="flex w-[160px] shrink-0 flex-col gap-1">
        <div
          className="relative overflow-hidden rounded-sm"
          style={{ border: `2px solid ${color}`, height: 94 }}
        >
          <EdgeFrame
            src={`vod://xivr/${path}`}
            at={isStart ? clip.start : lastFrame(clip)}
            onFrame={isStart ? onStartFrame : onStopFrame}
          />
          <span
            className="absolute left-0 top-0 rounded-br-sm px-1.5 text-[11px] font-bold text-black"
            style={{ background: color }}
          >
            {title}
          </span>
          <span className="absolute bottom-0 right-0 bg-black/70 px-1 font-mono text-[12px] font-semibold text-white">
            {clipTime(clip[edge])}
          </span>
        </div>
        <div className="flex gap-1">
          {(
            [
              [-1, '-1s', '1 second earlier'],
              [-frame, '-1f', '1 frame earlier'],
              [frame, '+1f', '1 frame later'],
              [1, '+1s', '1 second later'],
            ] as const
          ).map(([by, text, hint]) => (
            <SmallButton
              key={text}
              title={hint}
              onClick={() => nudge(edge, by)}
            >
              {text}
            </SmallButton>
          ))}
        </div>
        <div className="flex gap-1">
          <SmallButton
            title={`${verb} the clip at the frame on screen (${key})`}
            onClick={() => setHere(edge)}
          >
            Set here ({key})
          </SmallButton>
          <SmallButton
            title={`Play the ${snippet.toLowerCase()} ${SNIPPET} seconds of the clip`}
            onClick={() => playFrom(from, Math.min(clip.stop, from + SNIPPET))}
          >
            <Play size={11} className="mr-1" />
            {snippet} {SNIPPET}s
          </SmallButton>
        </div>
      </div>
    );
  };

  const handle = (edge: Edge) =>
    inView(clip[edge]) && (
      <div
        role="slider"
        aria-label={EDGES[edge].label}
        aria-valuenow={clip[edge]}
        tabIndex={-1}
        className={`absolute inset-y-0 z-20 flex w-[14px] cursor-ew-resize items-center justify-center ${
          // Outside the clip, with the inner side on the exact time.
          edge === 'start' ? '-translate-x-full rounded-l' : 'rounded-r'
        }`}
        style={{ left: left(clip[edge]), background: EDGES[edge].color }}
        onPointerDown={(event) => drag(event, edge)}
      >
        <span className="h-6 w-[2px] rounded bg-black/60" />
      </div>
    );

  const zoomButton = (
    title: string,
    Icon: typeof Plus,
    onClick: () => void,
  ) => (
    <Button variant="ghost" size="xs" title={title} onClick={onClick}>
      <Icon size={16} />
    </Button>
  );

  return (
    <div
      className="flex w-full select-none gap-3 border border-background-dark-gradient-to bg-background-dark-gradient-to px-3 py-2"
      style={{ height: CLIP_EDITOR_HEIGHT }}
    >
      {edgeControls('start')}

      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <div className="mx-[14px] flex flex-col">
          <div
            ref={track}
            className="relative cursor-pointer bg-black/50"
            style={{ height: TRACK_HEIGHT }}
            onPointerDown={(event) => drag(event, 'head')}
            onWheel={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              const along = (event.clientX - box.left) / box.width;
              zoom(event.deltaY > 0 ? 1.25 : 0.8, view.start + along * span);
            }}
          >
            <div className="absolute inset-0 overflow-hidden">
              <div
                className="absolute inset-y-0 border-y-2 border-[#bb4220] bg-[#bb4220]/45"
                style={{
                  left: left(clip.start),
                  width: percent(clip.stop - clip.start, span),
                }}
              />
              <Waveform {...{ path, width, view, clip, duration }} />
            </div>
            {handle('start')}
            {handle('stop')}
            {inView(head) && (
              <div
                className="pointer-events-none absolute -bottom-1 -top-1 z-30 w-[2px] -translate-x-1/2 bg-white"
                style={{ left: left(head), boxShadow: '0 0 3px black' }}
              />
            )}
          </div>

          <div className="relative h-[18px]">
            {ticks.map((time) => (
              <span
                key={time}
                className="absolute top-[3px] -translate-x-1/2 font-mono text-[10px] text-foreground-lighter"
                style={{ left: left(time) }}
              >
                {step < 1 ? clipTime(time).slice(0, -1) : mmSs(time)}
              </span>
            ))}
          </div>

          <div className="relative h-[14px]">
            {marks.map(
              ({ at, icon }, index) =>
                inView(at) && (
                  <span
                    key={index}
                    className="absolute top-0 -translate-x-1/2"
                    style={{ left: left(at) }}
                  >
                    {icon}
                  </span>
                ),
            )}
          </div>

          <div
            className="relative mt-1 h-[10px] cursor-pointer rounded-sm bg-[#5A2F27]"
            title="The whole recording. Click to look at another part."
            onPointerDown={pan}
          >
            <div
              className="absolute inset-y-0 min-w-[2px] bg-[#bb4220]"
              style={{
                left: percent(clip.start, duration),
                width: percent(clip.stop - clip.start, duration),
              }}
            />
            <div
              className="absolute -inset-y-[2px] min-w-[6px] rounded-sm border border-white/80 bg-white/10"
              style={{
                left: percent(view.start, duration),
                width: percent(span, duration),
              }}
            />
          </div>
        </div>

        <div className="flex items-center gap-1">
          {controls}
          {zoomButton('Zoom out', Minus, () => zoom(1.6))}
          {zoomButton('Zoom in', Plus, () => zoom(1 / 1.6))}
          {zoomButton('Show the whole clip', Scan, () =>
            setView(viewOfClip(clip, duration)),
          )}
          <span className="flex-1 whitespace-nowrap text-center font-mono text-[12px] text-foreground-lighter">
            Length {clipTime(clip.stop - clip.start)}
          </span>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => playFrom(clip.start, clip.stop)}
          >
            <Play size={13} className="mr-1" />
            Play clip
          </Button>
          <Button variant="ghost" size="xs" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            size="xs"
            onClick={() => onSave(framesOf(clip, shown.current, frame))}
          >
            Save clip
          </Button>
        </div>
      </div>

      {edgeControls('stop')}
    </div>
  );
};

export default ClipEditor;
