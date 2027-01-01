import noobs from 'noobs';
import {
  getPerformance,
  measureRecording,
  startMeasuring,
  stopMeasuring,
} from '../../main/performance';

const stats = {
  activeFps: 60,
  targetFps: 60,
  averageFrameTimeMs: 2,
  renderedFrames: 1000,
  laggedFrames: 10,
  encodedFrames: 0,
  skippedFrames: 0,
};

const second = (missed: number, skipped: number) => {
  stats.renderedFrames += 60;
  stats.encodedFrames += 60;
  stats.laggedFrames += missed;
  stats.skippedFrames += skipped;
  jest.advanceTimersByTime(1000);
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(noobs.GetPerformanceStats).mockImplementation(() => ({
    ...stats,
  }));
});

afterEach(() => {
  stopMeasuring();
  jest.useRealTimers();
});

test('counts frames since the buffer started', () => {
  expect(getPerformance()).toBeUndefined();
  startMeasuring();
  second(0, 0);
  second(6, 3);
  const result = getPerformance();
  expect(result?.frames).toEqual({
    rendered: 120,
    missed: 6,
    encoded: 120,
    skipped: 3,
  });
  expect(result?.history.map((h) => h.frames.missed)).toEqual([0, 6]);
});

test('a recording counts from where it starts in the buffer', () => {
  startMeasuring();
  for (let i = 0; i < 10; i++) second(1, 0);
  measureRecording(4);
  second(1, 0);
  expect(getPerformance()?.frames).toMatchObject({ rendered: 300, missed: 5 });
});

test('a recording longer than the buffer counts all of it', () => {
  startMeasuring();
  second(1, 0);
  measureRecording(60);
  expect(getPerformance()?.frames).toMatchObject({ rendered: 60, missed: 1 });
});

test('keeps two minutes', () => {
  startMeasuring();
  for (let i = 0; i < 300; i++) second(0, 0);
  expect(getPerformance()?.history).toHaveLength(120);
  expect(getPerformance()?.frames.rendered).toBe(300 * 60);
});
