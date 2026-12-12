import fs from 'fs';
import os from 'os';
import path from 'path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cclog-'));
const logDir = path.join(tmp, 'IINACT');
fs.mkdirSync(logDir);

jest.mock('electron', () => ({
  app: { getPath: jest.fn(() => tmp) },
}));
jest.mock('../../config/ConfigService', () => ({
  __esModule: true,
  default: { getInstance: () => ({ get: () => logDir }) },
}));

// eslint-disable-next-line import/first
import CCLogDeaths from '../../main/CCLogDeaths';

const S = Date.parse('2026-12-12T06:00:00.000Z');

/** IINACT style timestamp: 7 fractional digits and an explicit offset. */
const ts = (ms: number) =>
  new Date(ms).toISOString().replace(/\.(\d{3})Z$/, '.$10000+00:00');

const ability = (
  ms: number,
  src: [string, string],
  action: [string, string],
  tgt: [string, string],
  tgtHp: [number, number],
  srcHp: [number, number] = [50000, 8000],
) => {
  const f = Array(47).fill('0');
  f[0] = '21';
  f[1] = ts(ms);
  [f[2], f[3]] = src;
  [f[4], f[5]] = action;
  [f[6], f[7]] = tgt;
  f[24] = String(tgtHp[0]);
  f[25] = '60000';
  f[26] = String(tgtHp[1]);
  f[27] = '10000';
  f[34] = String(srcHp[0]);
  f[35] = '60000';
  f[36] = String(srcHp[1]);
  f[37] = '10000';
  return f.join('|');
};
const death = (ms: number, victim: [string, string], by: [string, string]) =>
  `25|${ts(ms)}|${victim[0]}|${victim[1]}|${by[0]}|${by[1]}|hash`;

const A: [string, string] = ['10000001', 'Alice Aa'];
const B: [string, string] = ['10000002', 'Bob Bb'];
const C: [string, string] = ['10000003', 'Cara Cc'];
const GUARD: [string, string] = ['717E', 'Guard'];
const HIT: [string, string] = ['A209', 'Frost Star'];

beforeAll(() => {
  const lines: string[] = [];
  // Enough earlier traffic that the reader has to binary search.
  for (let i = 0; i < 12000; i += 1) {
    lines.push(
      `00|${ts(S - 3_600_000 + i * 250)}|0039||Some unrelated chat line padding|hash`,
    );
  }
  lines.push(
    ability(S + 10_000, A, GUARD, A, [50000, 8000]),
    ability(S + 20_000, B, HIT, A, [30000, 6500]),
    ability(S + 21_000, B, HIT, A, [0, 0]),
    death(S + 23_000, A, B),
    ability(S + 100_000, C, GUARD, C, [50000, 9000]),
    ability(S + 150_000, B, HIT, C, [1000, 2000]),
    ability(S + 151_000, B, HIT, C, [0, 0]),
    death(S + 152_000, C, B),
    // Long after the match: not part of it.
    death(S + 900_000, B, C),
  );
  fs.writeFileSync(
    path.join(logDir, 'Network_30307_20261212.log'),
    `${lines.join('\n')}\n`,
  );
  // Not a network log: must be ignored.
  fs.writeFileSync(path.join(logDir, 'Network_30307_20261212 - Copy.log'), 'x');
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('reads MP and Guard state at each knockout', async () => {
  const r = await CCLogDeaths.getInstance().get([
    { id: 'm1', start: S, end: S + 300_000 },
  ]);
  expect(r.m1).toEqual([
    // Killing blow at +21s; MP from the last hit while alive; Guard 11s ago.
    { name: 'Alice Aa', t: S + 21_000, mp: 6500, guardAgo: 11 },
    // Guard used 51s earlier is off cooldown again.
    { name: 'Cara Cc', t: S + 151_000, mp: 2000 },
  ]);
});

test('returns null when no log covers the match, and caches results', async () => {
  const r = await CCLogDeaths.getInstance().get([
    {
      id: 'old',
      start: S - 86_400_000 * 30,
      end: S - 86_400_000 * 30 + 300_000,
    },
    { id: 'm1', start: S, end: S + 300_000 },
  ]);
  expect(r.old).toBeNull();
  expect(r.m1).toHaveLength(2);
  const cache = JSON.parse(
    fs.readFileSync(path.join(tmp, 'cc-log-deaths.json'), 'utf-8'),
  );
  expect(Object.keys(cache.matches).sort()).toEqual(['m1', 'old']);
});
