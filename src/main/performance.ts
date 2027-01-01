/** How well OBS keeps up. OBS counts frames from its start, so compare. */
import noobs, { type PerformanceStats } from 'noobs';
import type { FrameCounts, RecorderPerformance } from './types';

const INTERVAL_MS = 1000;
const HISTORY_SECONDS = 120;

type Sample = { time: number; stats: PerformanceStats };

/** When the buffer or the recording started. Undefined while OBS is off. */
let start: Sample | undefined;
/** Oldest first. */
let samples: Sample[] = [];
let timer: NodeJS.Timeout | undefined;

const takeSample = (): Sample => ({
  time: performance.now(),
  stats: noobs.GetPerformanceStats(),
});

const framesBetween = (
  a: PerformanceStats,
  b: PerformanceStats,
): FrameCounts => ({
  rendered: b.renderedFrames - a.renderedFrames,
  missed: b.laggedFrames - a.laggedFrames,
  encoded: b.encodedFrames - a.encodedFrames,
  skipped: b.skippedFrames - a.skippedFrames,
});

export const stopMeasuring = () => {
  clearInterval(timer);
  start = undefined;
  samples = [];
};

export const startMeasuring = () => {
  stopMeasuring();
  start = takeSample();
  samples = [start];
  timer = setInterval(() => {
    samples = [...samples.slice(-HISTORY_SECONDS), takeSample()];
  }, INTERVAL_MS);
};

/** Counts from `offset` seconds ago, where the recording starts. */
export const measureRecording = (offset: number) => {
  const from = performance.now() - offset * 1000;
  start = samples.filter((s) => s.time <= from).at(-1) ?? start;
};

export const logPerformance = () => {
  if (!start) return;
  const { stats } = takeSample();
  console.info('[Performance] Recording', {
    ...framesBetween(start.stats, stats),
    fps: stats.activeFps,
    targetFps: stats.targetFps,
    renderMs: stats.averageFrameTimeMs,
  });
};

/** Undefined while nothing is recorded or buffered. */
export const getPerformance = (): RecorderPerformance | undefined => {
  if (!start) return undefined;
  const { stats } = takeSample();
  return {
    fps: stats.activeFps,
    targetFps: stats.targetFps,
    renderMs: stats.averageFrameTimeMs,
    frames: framesBetween(start.stats, stats),
    history: samples.slice(1).map((sample, i) => ({
      fps: sample.stats.activeFps,
      renderMs: sample.stats.averageFrameTimeMs,
      frames: framesBetween((samples[i] ?? sample).stats, sample.stats),
    })),
  };
};
