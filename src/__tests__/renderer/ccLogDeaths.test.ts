import { CCLogDeath, PvpStatsKill } from '../../main/types';
import {
  addDeath,
  alignLogDeaths,
  avgMp,
  guardLeft,
  guardReadyRate,
  newDeathAgg,
  recuperateRate,
} from '../../renderer/components/PvpStats/ccLogDeaths';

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
  // The log's clock runs 11s ahead of PvpStats'.
  const log: CCLogDeath[] = [
    { name: 'A', t: 1_011_200, mp: 4000 },
    { name: 'B', t: 1_015_900, mp: 0, guardAgo: 5 },
    { name: 'A', t: 1_070_800, mp: 9000 },
    { name: 'C', t: 1_020_000, mp: 100 },
  ];
  const m = alignLogDeaths(kills, log);
  expect(m.get(kills[0])).toBe(log[0]);
  expect(m.get(kills[1])).toBe(log[1]);
  expect(m.get(kills[2])).toBe(log[2]);
  expect(m.size).toBe(3);
});

test('leaves knockouts unmatched when the log has nothing close', () => {
  const kills = [kill('A', 1_000_000)];
  const m = alignLogDeaths(kills, [{ name: 'B', t: 1_000_000, mp: 1 }]);
  expect(m.size).toBe(0);
});

test('aggregates MP, unused Recuperates and Guard readiness', () => {
  const a = newDeathAgg();
  addDeath(a, { name: 'A', t: 0, mp: 5000 });
  addDeath(a, { name: 'A', t: 0, mp: 1000, guardAgo: 12 });
  addDeath(a, { name: 'A', t: 0 });
  expect(avgMp(a)).toBe(3000);
  expect(recuperateRate(a)).toBe(0.5);
  expect(guardReadyRate(a)).toBeCloseTo(2 / 3);
  expect(guardLeft({ name: 'A', t: 0, guardAgo: 12 })).toBe(18);
});
