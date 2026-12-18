import {
  MIN_CLIP,
  MIN_VIEW,
  clipTime,
  framesOf,
  moveEdge,
  setEdge,
  viewAround,
  viewOfClip,
  zoomView,
} from '../../renderer/clipMath';

const clip = { start: 100, stop: 110 };

describe('clipMath', () => {
  it('moves an edge but never past the other or outside the video', () => {
    expect(moveEdge(clip, 'start', 104, 300)).toEqual({
      start: 104,
      stop: 110,
    });
    expect(moveEdge(clip, 'start', 200, 300).start).toBe(110 - MIN_CLIP);
    expect(moveEdge(clip, 'start', -5, 300).start).toBe(0);
    expect(moveEdge(clip, 'stop', 50, 300).stop).toBe(100 + MIN_CLIP);
    expect(moveEdge(clip, 'stop', 400, 300).stop).toBe(300);
  });

  it('moves the whole clip when an edge is set past the other one', () => {
    expect(setEdge(clip, 'start', 150, 300)).toEqual({ start: 150, stop: 160 });
    expect(setEdge(clip, 'stop', 50, 300)).toEqual({ start: 40, stop: 50 });
    expect(setEdge(clip, 'start', 295, 300)).toEqual({ start: 295, stop: 300 });
    expect(setEdge(clip, 'stop', 4, 300)).toEqual({ start: 0, stop: 4 });
  });

  it('keeps the close-up inside the recording', () => {
    expect(viewAround(2, 20, 300)).toEqual({ start: 0, stop: 20 });
    expect(viewAround(299, 20, 300)).toEqual({ start: 280, stop: 300 });
    expect(viewAround(1, 50, 3)).toEqual({ start: 0, stop: 3 });
    expect(viewOfClip(clip, 300)).toEqual({ start: 97, stop: 113 });
  });

  it('cuts around the frames that were shown', () => {
    const out = framesOf(clip, { start: 99.99, stop: 109.9 }, 0.1);
    expect(out.start).toBeCloseTo(99.94);
    expect(out.stop).toBeCloseTo(109.95);
    // A preview that has not caught up yet is ignored.
    const late = framesOf(clip, { start: 80 }, 0.1);
    expect(late.start).toBeCloseTo(99.95);
    expect(late.stop).toBeCloseTo(109.95);
  });

  it('zooms around the pointer', () => {
    const v = zoomView({ start: 100, stop: 120 }, 0.5, 105, 300);
    expect(v).toEqual({ start: 102.5, stop: 112.5 });
    const closest = zoomView(v, 0.01, 105, 300);
    expect(closest.stop - closest.start).toBeCloseTo(MIN_VIEW);
  });

  it('writes times to the hundredth', () => {
    expect(clipTime(111.55)).toBe('1:51.55');
    expect(clipTime(59.999)).toBe('1:00.00');
    expect(clipTime(8.35)).toBe('0:08.35');
  });
});
