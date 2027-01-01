import type { Kill, PlayerDeath } from 'ccstats/types';
import { alignLogDeaths, guardLeft } from 'ccstats/stats/log';

const kill = (victim: string, timestamp: number): Kill => ({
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
  const log: PlayerDeath[] = [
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

test('tells how long Guard still took', () => {
  expect(guardLeft({ name: 'A', t: 0, guardAgo: 12 })).toBe(18);
});
