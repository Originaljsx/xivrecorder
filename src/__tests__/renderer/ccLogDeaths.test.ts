import type { CCLogDeath, PvpStatsKill } from 'main/types';
import { alignLogDeaths, deathStats, guardLeft } from 'renderer/stats/log';

const kill = (victim: string, timestamp: number): PvpStatsKill => ({
  victim,
  victimWorld: 'Sargatanas',
  timestamp,
});

test('aligns log knockouts despite a clock offset', () => {
  const kills = [
    kill('A', 1_000_000),
    kill('B', 1_005_000),
    kill('A', 1_060_000),
  ];
  // The log's clock is 11s ahead.
  const log: CCLogDeath[] = [
    { name: 'A', t: 1_011_200, mp: 4000 },
    { name: 'B', t: 1_015_900, mp: 0, guardAgo: 5 },
    { name: 'A', t: 1_070_800, mp: 9000 },
    { name: 'C', t: 1_020_000, mp: 100 },
  ];
  const m = alignLogDeaths(kills, log);
  expect([...m]).toEqual(kills.map((k, i) => [k, log[i]]));
});

test('leaves knockouts unmatched when the log has nothing close', () => {
  const kills = [kill('A', 1_000_000)];
  const m = alignLogDeaths(kills, [{ name: 'B', t: 1_000_000, mp: 1 }]);
  expect(m.size).toBe(0);
});

test('aggregates MP, unused Recuperates and Guard readiness', () => {
  const stats = deathStats([
    { name: 'A', t: 0, mp: 5000 },
    { name: 'A', t: 0, mp: 1000, guardAgo: 12 },
    { name: 'A', t: 0 },
  ]);
  expect(stats).toEqual({
    deaths: 3,
    mpDeaths: 2,
    averageMp: 3000,
    recuperate: 1,
    guardReady: 2,
  });
  expect(guardLeft({ name: 'A', t: 0, guardAgo: 12 })).toBe(18);
});
