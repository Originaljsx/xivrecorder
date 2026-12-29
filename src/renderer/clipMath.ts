/** All times are in seconds. */
export type Range = { start: number; stop: number };

export const MIN_CLIP = 0.25;
export const MIN_VIEW = 4;

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

/** Stops at the other edge. */
export const moveEdge = (
  clip: Range,
  edge: keyof Range,
  to: number,
  duration: number,
): Range =>
  edge === 'start'
    ? { ...clip, start: clamp(to, 0, clip.stop - MIN_CLIP) }
    : { ...clip, stop: clamp(to, clip.start + MIN_CLIP, duration) };

/**
 * If the playhead is past the other edge, move the whole clip and keep its
 * length.
 */
export const setEdge = (
  clip: Range,
  edge: keyof Range,
  to: number,
  duration: number,
): Range => {
  const length = clip.stop - clip.start;
  if (edge === 'start' && to > clip.stop - MIN_CLIP) {
    const start = clamp(to, 0, duration - MIN_CLIP);
    return { start, stop: Math.min(duration, start + length) };
  }
  if (edge === 'stop' && to < clip.start + MIN_CLIP) {
    const stop = clamp(to, MIN_CLIP, duration);
    return { start: Math.max(0, stop - length), stop };
  }
  return moveEdge(clip, edge, to, duration);
};

/**
 * Cut half a frame outside the previewed frames, so rounding can't add or drop
 * one.
 */
export const framesOf = (
  clip: Range,
  shown: Partial<Range>,
  frame: number,
): Range => {
  const near = (stamp: number | undefined, time: number) =>
    stamp !== undefined && Math.abs(stamp - time) < frame * 2 ? stamp : time;
  const first = near(shown.start, clip.start);
  const last = near(shown.stop, clip.stop - frame);
  return {
    start: Math.max(0, first - frame / 2),
    stop: Math.max(first, last) + frame / 2,
  };
};

/** Kept inside the recording. */
export const viewAround = (
  centre: number,
  span: number,
  duration: number,
): Range => {
  const size = clamp(span, Math.min(MIN_VIEW, duration), duration);
  const start = clamp(centre - size / 2, 0, duration - size);
  return { start, stop: start + size };
};

/** The clip plus some room on both sides. */
export const viewOfClip = (clip: Range, duration: number): Range =>
  viewAround(
    (clip.start + clip.stop) / 2,
    Math.max(MIN_VIEW, (clip.stop - clip.start) * 1.6),
    duration,
  );

/** Keeps `at` in the same place on screen. */
export const zoomView = (
  view: Range,
  factor: number,
  at: number,
  duration: number,
): Range => {
  const span = view.stop - view.start;
  const size = clamp(span * factor, Math.min(MIN_VIEW, duration), duration);
  const start = clamp(
    at - ((at - view.start) / span) * size,
    0,
    duration - size,
  );
  return { start, stop: start + size };
};

/** Spacing that fits about `count` labels. */
export const tickStep = (span: number, count: number) =>
  [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((s) => span / s <= count) ??
  600;

/** 1:51.55 */
export const clipTime = (seconds: number) => {
  const hundredths = Math.round(Math.max(0, seconds) * 100);
  const mins = Math.floor(hundredths / 6000);
  const secs = ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0');
  return `${mins}:${secs}`;
};
