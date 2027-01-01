import { DeathTracker } from 'pvp-log/deaths';
import { splitLine } from 'pvp-log/line';

const [A, B, C] = ['10000001', '10000002', '10000003'];
const [GUARD, HIT] = ['717E', 'A209'];

const ability = (
  src: string,
  action: string,
  tgt: string,
  ...hpMp: number[]
) => {
  const f = Array<string>(47).fill('0');
  [f[0], f[2], f[4], f[6]] = ['21', src, action, tgt];
  [f[24], f[25], f[26]] = [String(hpMp[0]), '60000', String(hpMp[1])];
  [f[34], f[35], f[36]] = ['50000', '60000', '8000'];
  return f.join('|');
};
const death = (victim: string, by: string) => `25|ts|${victim}|x|${by}|x|hash`;

test('reads MP and Guard state at each knockout', () => {
  const tracker = new DeathTracker(0, () => ({ killer: B }));
  const lines: [number, string][] = [
    [10_000, ability(A, GUARD, A, 50000, 8000)],
    [20_000, ability(B, HIT, A, 30000, 6500)],
    [21_000, ability(B, HIT, A, 0, 0)],
    [23_000, death(A, B)],
    [100_000, ability(C, GUARD, C, 50000, 9000)],
    [150_000, ability(B, HIT, C, 1000, 2000)],
    [151_000, ability(B, HIT, C, 0, 0)],
    [152_000, death(C, B)],
  ];
  lines.forEach(([t, line]) => tracker.add(splitLine(line), t));
  expect(tracker.result()).toEqual([
    // MP is from the last hit while alive, Guard was 11s ago.
    { player: A, killer: B, t: 21_000, mp: 6500, guardAgo: 11 },
    // Guard was 51s ago, so it's ready again.
    { player: C, killer: B, t: 151_000, mp: 2000 },
  ]);
});
