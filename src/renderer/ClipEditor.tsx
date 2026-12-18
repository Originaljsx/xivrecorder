/**
 * Picks the part of a recording to save as a clip. The frame the clip opens
 * on and the one it ends on are always on screen, next to a close-up of that
 * part of the recording with its sound drawn on it.
 */
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Minus, Play, Plus, Scan } from 'lucide-react';
import { SliderMark } from 'main/types';
import { Button } from './components/Button/Button';
import {
  Range,
  clipTime,
  framesOf,
  moveEdge,
  setEdge,
  tickStep,
  viewAround,
  viewOfClip,
  zoomView,
} from './clipMath';
import { secToMmSs } from './rendererutils';

export const CLIP_EDITOR_HEIGHT = 208;

/** How much the "Hear" buttons play. */
const SNIPPET = 2;
const START_COLOR = '#22c55e';
const STOP_COLOR = '#f43f5e';
const TRACK_HEIGHT = 72;

type Edge = keyof Range;

type Props = {
  /** The player showing the recording. */
  getVideo: () => HTMLVideoElement | null;
  /** The recording's address, for the two preview frames. */
  src: string;
  /** The recording's path on disk, for its sound. */
  path: string;
  duration: number;
  fps: number;
  /** Where the recording is when the editor opens. */
  initial: number;
  marks: SliderMark[];
  playing: boolean;
  setPlaying: (playing: boolean) => void;
  /** Play and volume buttons. */
  controls: ReactNode;
  onSave: (clip: Range) => void;
  onCancel: () => void;
};

/**
 * Seeking a video again before it has finished the last seek makes it freeze
 * until the dragging stops. This waits, then goes to the newest position.
 */
const useSeek = (getVideo: () => HTMLVideoElement | null) => {
  const wanted = useRef<number | null>(null);
  return useCallback(
    (to: number) => {
      const go = () => {
        const video = getVideo();
        if (!video) wanted.current = null;
        if (!video || wanted.current === null) return;
        if (video.seeking) {
          video.addEventListener('seeked', go, { once: true });
          return;
        }
        video.currentTime = wanted.current;
        wanted.current = null;
      };
      const waiting = wanted.current !== null;
      wanted.current = to;
      if (!waiting) go();
    },
    [getVideo],
  );
};

/** The single frame the clip starts or ends on. */
const EdgeFrame = ({
  src,
  at,
  onFrame,
}: {
  src: string;
  at: number;
  /** The time the frame on screen is stamped with in the recording. */
  onFrame: (stamp: number) => void;
}) => {
  const ref = useRef<HTMLVideoElement>(null);
  const getVideo = useCallback(() => ref.current, []);
  const seek = useSeek(getVideo);
  useEffect(() => seek(at), [seek, at]);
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
  }, [onFrame]);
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

const ClipEditor = ({
  getVideo,
  src,
  path,
  duration,
  fps,
  initial,
  marks,
  playing,
  setPlaying,
  controls,
  onSave,
  onCancel,
}: Props) => {
  const frame = 1 / fps;
  const [clip, setClip] = useState<Range>(() => ({
    start: Math.max(0, initial - 15),
    stop: Math.min(duration, initial + 15),
  }));
  const [view, setView] = useState<Range>(() => viewOfClip(clip, duration));
  const [head, setHead] = useState(initial);
  const [peaks, setPeaks] = useState<Uint8Array | null>(null);
  const [width, setWidth] = useState(0);

  const track = useRef<HTMLDivElement>(null);
  const overview = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  // For the listeners below, which outlive a render.
  const clipRef = useRef(clip);
  clipRef.current = clip;
  const viewRef = useRef(view);
  viewRef.current = view;
  const headRef = useRef(head);
  headRef.current = head;

  /** Where playback stops. Null to carry on past the end of the clip. */
  const stopAt = useRef<number | null>(null);
  const dragging = useRef(false);

  /** The frames the two previews are showing. */
  const shown = useRef<Partial<Range>>({});
  const onStartFrame = useCallback((stamp: number) => {
    shown.current.start = stamp;
  }, []);
  const onStopFrame = useCallback((stamp: number) => {
    shown.current.stop = stamp;
  }, []);

  const seek = useSeek(getVideo);

  /** The last frame that is part of the clip. */
  const lastFrame = useCallback(
    (c: Range) => Math.max(c.start, c.stop - frame),
    [frame],
  );

  const showAt = useCallback(
    (t: number) => {
      const to = Math.max(0, Math.min(duration - frame, t));
      setHead(to);
      seek(to);
    },
    [duration, frame, seek],
  );

  const pause = useCallback(() => {
    getVideo()?.pause();
    setPlaying(false);
  }, [getVideo, setPlaying]);

  useEffect(() => {
    let live = true;
    window.electron.ipcRenderer
      .getWaveform(path)
      .then((p) => live && setPeaks(p))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [path]);

  useEffect(() => {
    const el = track.current;
    if (!el) return undefined;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);

  // Follow the player, and stop it on the clip's last frame.
  useEffect(() => {
    const video = getVideo();
    if (!video) return undefined;
    let id = 0;

    const follow = () => {
      if (!video.paused) {
        const at = video.currentTime;
        const end = stopAt.current;
        if (end !== null && !video.seeking && at >= end - frame / 2) {
          stopAt.current = null;
          pause();
          showAt(end - frame);
        } else {
          setHead(at);
        }
      }
      id = requestAnimationFrame(follow);
    };

    const onPlay = () => {
      if (stopAt.current !== null) return;
      const { start, stop } = clipRef.current;
      const at = headRef.current;
      if (at > stop + frame) return; // Looking at what comes after the clip.
      if (at >= stop - frame * 1.5) video.currentTime = start;
      stopAt.current = stop;
    };
    const onPause = () => {
      stopAt.current = null;
    };
    // Seeks from elsewhere: the arrow keys, the match window.
    const onSeeked = () => {
      if (video.paused && !dragging.current) setHead(video.currentTime);
    };

    id = requestAnimationFrame(follow);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('seeked', onSeeked);
    if (!video.paused) onPlay();
    return () => {
      cancelAnimationFrame(id);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('seeked', onSeeked);
    };
  }, [getVideo, frame, pause, showAt]);

  const playFrom = (from: number, until: number) => {
    const video = getVideo();
    if (!video) return;
    stopAt.current = until;
    video.currentTime = from;
    setHead(from);
    setPlaying(true);
  };

  /** Apply a change to one edge and show the frame it landed on. */
  const change = useCallback(
    (next: Range, edge: Edge) => {
      setClip(next);
      showAt(edge === 'start' ? next.start : lastFrame(next));
    },
    [lastFrame, showAt],
  );

  const nudge = (edge: Edge, by: number) => {
    pause();
    const next = moveEdge(clip, edge, clip[edge] + by, duration);
    change(next, edge);
    if (next[edge] < view.start || next[edge] > view.stop) {
      setView(viewAround(next[edge], view.stop - view.start, duration));
    }
  };

  const setHere = useCallback(
    (edge: Edge) => {
      // The frame on screen should be in the clip, whichever edge it is.
      const at = headRef.current + (edge === 'stop' ? frame : 0);
      setClip(setEdge(clipRef.current, edge, at, duration));
    },
    [duration, frame],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'i') setHere('start');
      if (e.key === 'o') setHere('stop');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setHere]);

  /** Drag an edge or the playhead along the close-up. */
  const drag = (e: React.PointerEvent, what: Edge | 'head') => {
    const el = track.current;
    if (!el || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const box = el.getBoundingClientRect();
    const wasPlaying = playing;
    pause();
    dragging.current = true;

    let x = e.clientX;
    const timeAt = () => {
      const v = viewRef.current;
      const along = Math.max(0, Math.min(1, (x - box.left) / box.width));
      return v.start + along * (v.stop - v.start);
    };
    // Keeps the edge from jumping to the middle of the pointer.
    const grab = what === 'head' ? 0 : clip[what] - timeAt();
    const apply = () => {
      if (what === 'head') showAt(timeAt());
      else
        change(
          moveEdge(clipRef.current, what, timeAt() + grab, duration),
          what,
        );
    };
    if (what === 'head') apply();

    // Held past either side, the close-up scrolls along.
    const scroll = window.setInterval(() => {
      const over = x < box.left ? x - box.left : Math.max(0, x - box.right);
      if (over === 0) return;
      const v = viewRef.current;
      const span = v.stop - v.start;
      const by = Math.max(-1, Math.min(1, over / 80)) * span * 0.05;
      const next = viewAround(v.start + span / 2 + by, span, duration);
      viewRef.current = next;
      setView(next);
      apply();
    }, 50);

    const onMove = (m: PointerEvent) => {
      x = m.clientX;
      apply();
    };
    const onUp = () => {
      window.clearInterval(scroll);
      dragging.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (what === 'head' && wasPlaying) setPlaying(true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  /** Move the close-up to another part of the recording. */
  const pan = (e: React.PointerEvent) => {
    const el = overview.current;
    if (!el || e.button !== 0) return;
    e.preventDefault();
    const box = el.getBoundingClientRect();
    const to = (clientX: number) =>
      setView((v) =>
        viewAround(
          ((clientX - box.left) / box.width) * duration,
          v.stop - v.start,
          duration,
        ),
      );
    to(e.clientX);
    const onMove = (m: PointerEvent) => to(m.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const span = view.stop - view.start;
  const left = (t: number) => `${((t - view.start) / span) * 100}%`;
  const inView = (t: number) => t >= view.start && t <= view.stop;

  // The sound, brighter inside the clip.
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || width === 0) return;
    const ratio = window.devicePixelRatio || 1;
    el.width = Math.round(width * ratio);
    el.height = Math.round(TRACK_HEIGHT * ratio);
    ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, width, TRACK_HEIGHT);
    if (!peaks || peaks.length === 0) return;
    const perSecond = peaks.length / duration;
    const bars = Math.floor(width / 3);
    for (let i = 0; i < bars; i++) {
      const from = view.start + (i / bars) * span;
      const to = view.start + ((i + 1) / bars) * span;
      let level = 0;
      const last = Math.max(from * perSecond + 1, to * perSecond);
      for (let p = Math.floor(from * perSecond); p < last; p++) {
        level = Math.max(level, peaks[p] ?? 0);
      }
      const h = Math.max(1, Math.sqrt(level / 255) * (TRACK_HEIGHT - 12));
      const inside = from >= clip.start && from < clip.stop;
      ctx.fillStyle = inside ? '#e5e7eb' : '#5b5b5b';
      ctx.fillRect(i * 3, (TRACK_HEIGHT - h) / 2, 2, h);
    }
  }, [peaks, width, view, span, clip, duration]);

  const ticks: number[] = [];
  const step = tickStep(span, Math.max(3, width / 80));
  for (let t = Math.ceil(view.start / step) * step; t <= view.stop; t += step) {
    ticks.push(t);
  }

  const renderEdge = (edge: Edge) => {
    const isStart = edge === 'start';
    const color = isStart ? START_COLOR : STOP_COLOR;
    const small = 'h-6 flex-1 px-0 text-[11px]';
    return (
      <div className="flex w-[160px] shrink-0 flex-col gap-1">
        <div
          className="relative overflow-hidden rounded-sm"
          style={{ border: `2px solid ${color}`, height: 94 }}
        >
          <EdgeFrame
            src={src}
            at={isStart ? clip.start : lastFrame(clip)}
            onFrame={isStart ? onStartFrame : onStopFrame}
          />
          <span
            className="absolute left-0 top-0 rounded-br-sm px-1.5 text-[11px] font-bold text-black"
            style={{ background: color }}
          >
            {isStart ? 'STARTS HERE' : 'ENDS HERE'}
          </span>
          <span className="absolute bottom-0 right-0 bg-black/70 px-1 font-mono text-[12px] font-semibold text-white">
            {clipTime(clip[edge])}
          </span>
        </div>
        <div className="flex gap-1">
          {[
            { by: -1, text: '-1s', title: '1 second earlier' },
            { by: -frame, text: '-1f', title: '1 frame earlier' },
            { by: frame, text: '+1f', title: '1 frame later' },
            { by: 1, text: '+1s', title: '1 second later' },
          ].map((n) => (
            <Button
              key={n.text}
              variant="secondary"
              size="xs"
              className={small}
              title={n.title}
              onClick={() => nudge(edge, n.by)}
            >
              {n.text}
            </Button>
          ))}
        </div>
        <div className="flex gap-1">
          <Button
            variant="secondary"
            size="xs"
            className={small}
            title={`${isStart ? 'Start' : 'End'} the clip at the frame on screen (${isStart ? 'I' : 'O'})`}
            onClick={() => setHere(edge)}
          >
            Set here ({isStart ? 'I' : 'O'})
          </Button>
          <Button
            variant="secondary"
            size="xs"
            className={small}
            title={`Play the ${isStart ? 'first' : 'last'} ${SNIPPET} seconds of the clip`}
            onClick={() =>
              isStart
                ? playFrom(
                    clip.start,
                    Math.min(clip.stop, clip.start + SNIPPET),
                  )
                : playFrom(Math.max(clip.start, clip.stop - SNIPPET), clip.stop)
            }
          >
            <Play size={11} className="mr-1" />
            {isStart ? 'First' : 'Last'} {SNIPPET}s
          </Button>
        </div>
      </div>
    );
  };

  const renderHandle = (edge: Edge) => {
    if (!inView(clip[edge])) return null;
    const isStart = edge === 'start';
    const color = isStart ? START_COLOR : STOP_COLOR;
    return (
      <div
        role="slider"
        aria-label={isStart ? 'Clip start' : 'Clip end'}
        aria-valuenow={clip[edge]}
        tabIndex={-1}
        className="absolute inset-y-0 z-20 flex w-[14px] cursor-ew-resize items-center justify-center"
        style={{
          left: left(clip[edge]),
          // Sits outside the clip, its inner side on the exact time.
          transform: isStart ? 'translateX(-100%)' : undefined,
          background: color,
          borderRadius: isStart ? '4px 0 0 4px' : '0 4px 4px 0',
        }}
        onPointerDown={(e) => drag(e, edge)}
      >
        <span className="h-6 w-[2px] rounded bg-black/60" />
      </div>
    );
  };

  return (
    <div
      className="flex w-full select-none gap-3 border border-background-dark-gradient-to bg-background-dark-gradient-to px-3 py-2"
      style={{ height: CLIP_EDITOR_HEIGHT }}
    >
      {renderEdge('start')}

      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <div className="mx-[14px] flex flex-col">
          <div
            ref={track}
            className="relative cursor-pointer bg-black/50"
            style={{ height: TRACK_HEIGHT }}
            onPointerDown={(e) => drag(e, 'head')}
            onWheel={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const at =
                view.start + ((e.clientX - box.left) / box.width) * span;
              setView(zoomView(view, e.deltaY > 0 ? 1.25 : 0.8, at, duration));
            }}
          >
            <div className="absolute inset-0 overflow-hidden">
              <div
                className="absolute inset-y-0"
                style={{
                  left: left(clip.start),
                  width: `${((clip.stop - clip.start) / span) * 100}%`,
                  background: 'rgba(187, 66, 32, 0.45)',
                  borderTop: '2px solid #bb4220',
                  borderBottom: '2px solid #bb4220',
                }}
              />
              <canvas
                ref={canvas}
                className="absolute inset-0"
                style={{ width: '100%', height: TRACK_HEIGHT }}
              />
            </div>
            {renderHandle('start')}
            {renderHandle('stop')}
            {inView(head) && (
              <div
                className="pointer-events-none absolute -bottom-1 -top-1 z-30 w-[2px] -translate-x-1/2 bg-white"
                style={{ left: left(head), boxShadow: '0 0 3px black' }}
              />
            )}
          </div>

          <div className="relative h-[18px]">
            {ticks.map((t) => (
              <span
                key={t}
                className="absolute top-[3px] -translate-x-1/2 font-mono text-[10px] text-foreground-lighter"
                style={{ left: left(t) }}
              >
                {step < 1 ? clipTime(t).slice(0, -1) : secToMmSs(t)}
              </span>
            ))}
          </div>

          <div className="relative h-[14px]">
            {marks
              .filter((m) => inView(m.value))
              .map((m, i) => (
                <span
                  // Two can share a time, and they never reorder.
                  // eslint-disable-next-line react/no-array-index-key
                  key={`${m.value}-${i}`}
                  className="absolute top-0 -translate-x-1/2"
                  style={{ left: left(m.value) }}
                >
                  {m.label}
                </span>
              ))}
          </div>

          <div
            ref={overview}
            className="relative mt-1 h-[10px] cursor-pointer rounded-sm bg-[#5A2F27]"
            title="The whole recording. Click to look at another part."
            onPointerDown={pan}
          >
            <div
              className="absolute inset-y-0 bg-[#bb4220]"
              style={{
                left: `${(clip.start / duration) * 100}%`,
                width: `${((clip.stop - clip.start) / duration) * 100}%`,
                minWidth: 2,
              }}
            />
            <div
              className="absolute -inset-y-[2px] rounded-sm border border-white/80 bg-white/10"
              style={{
                left: `${(view.start / duration) * 100}%`,
                width: `${(span / duration) * 100}%`,
                minWidth: 6,
              }}
            />
          </div>
        </div>

        <div className="flex items-center gap-1">
          {controls}
          <Button
            variant="ghost"
            size="xs"
            title="Zoom out"
            onClick={() =>
              setView(zoomView(view, 1.6, view.start + span / 2, duration))
            }
          >
            <Minus size={16} />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            title="Zoom in"
            onClick={() =>
              setView(zoomView(view, 1 / 1.6, view.start + span / 2, duration))
            }
          >
            <Plus size={16} />
          </Button>
          <Button
            variant="ghost"
            size="xs"
            title="Show the whole clip"
            onClick={() => setView(viewOfClip(clip, duration))}
          >
            <Scan size={16} />
          </Button>
          <div className="flex-1" />
          <span className="whitespace-nowrap font-mono text-[12px] text-foreground-lighter">
            Length {clipTime(clip.stop - clip.start)}
          </span>
          <div className="flex-1" />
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

      {renderEdge('stop')}
    </div>
  );
};

export default ClipEditor;
