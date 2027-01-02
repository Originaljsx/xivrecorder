import { computeRecords, computeSummary } from 'ccstats/stats/compute';
import type { Match } from 'ccstats/types';

const match = (id: string, time?: number): Match => {
  const player = {
    name: 'Alice Aa',
    world: 'Gilgamesh',
    job: 'PLD',
    jobId: 19,
    team: 'Astra' as const,
    kills: 2,
    ...(time !== undefined && { timeOnCrystal: time }),
  };
  return {
    id,
    winner: 'Astra',
    duration: 300,
    localPlayer: 'Alice Aa Gilgamesh',
    localTeam: 'Astra',
    teams: { Astra: { players: [player] }, Umbra: { players: [] } },
  };
};

test('matches without the crystal do not change the time on it', () => {
  const { local } = computeSummary([match('1', 60), match('2')]);
  expect(local.perMatch).toMatchObject({ kills: 2, timeOnCrystal: 60 });
  expect(local.perMin).toMatchObject({ kills: 0.4, timeOnCrystal: 12 });
  expect(computeSummary([match('2')]).local.total.timeOnCrystal).toBeNaN();
  expect(() => computeRecords([match('2')])).not.toThrow();
});
