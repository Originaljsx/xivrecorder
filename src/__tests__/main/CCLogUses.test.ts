import { splitLine, type LogLine } from 'parsing/logLine';
import UseTracker from '../../main/CCLogUses';

const S = Date.parse('2026-12-12T06:00:00.000Z');
const A = ['10000001', 'Alice Aa'];
const B = ['10000002', 'Bob Bb'];
const [PAEAN, AEGIS] = ['72D8', '73E6'];
const [WARD, GRACE, BARRIER] = ['C47', '882', 'C98'];

const start = splitLine(['33', 'ts', 'id', '40000001'].join('|'));
const end = splitLine(['33', 'ts', 'id', '40000002'].join('|'));
const use = (action: string, tgt: string[]) =>
  splitLine(['21', 'ts', ...A, action, 'x', ...tgt].join('|'));
const on = (status: string, seconds: number, tgt: string[]) =>
  splitLine(['26', 'ts', status, 'x', String(seconds), ...A, ...tgt].join('|'));
const off = (status: string, tgt: string[]) =>
  splitLine(['30', 'ts', status, 'x', '0.00', ...A, ...tgt].join('|'));

/** Times are in seconds. */
const run = (...lines: [number, LogLine][]) => {
  const tracker = new UseTracker(S);
  tracker.add(start, S);
  lines.forEach(([t, f]) => tracker.add(f, S + t * 1000));
  return tracker.result();
};

describe('Wasted abilities', () => {
  it("counts a Paean that didn't become Warden's Grace", () => {
    const uses = run(
      // Removed something right away. Logged on use and on hit.
      [10, use(PAEAN, B)],
      [10.6, use(PAEAN, B)],
      [10.6, on(GRACE, 4.96, B)],
      // Blocked something later.
      [40, use(PAEAN, A)],
      [40.6, on(WARD, 9.96, A)],
      [50.4, on(GRACE, 5, A)],
      // Ran out.
      [70, use(PAEAN, B)],
      [70.6, on(WARD, 9.96, B)],
      [80.6, off(WARD, B)],
    );
    expect(uses).toEqual({ 'Alice Aa': { 29400: [3, { 'Bob Bb': 1 }] } });
  });

  it('counts a Radiant Aegis that ran out or outlasted the match', () => {
    const uses = run(
      [10, use(AEGIS, A)],
      [10.9, on(BARRIER, 10, A)],
      [14, off(BARRIER, A)],
      [40, use(AEGIS, B)],
      [40.9, on(BARRIER, 10, B)],
      [50.9, off(BARRIER, B)],
      [90, use(AEGIS, A)],
      [90.9, on(BARRIER, 10, A)],
      [93, end],
      [93.5, off(BARRIER, A)],
    );
    expect(uses).toEqual({
      'Alice Aa': { 29670: [3, { 'Bob Bb': 1, 'Alice Aa': 1 }] },
    });
  });
});
