import { crystalPercent, pointAt } from 'pvp-log/crystal';
import type { Arena } from 'pvp-log/data';

const ARENAS: Arena[] = [
  'Palaistra',
  'VolcanicHeart',
  'CloudNine',
  'ClockworkCastleTown',
  'RedSands',
  'BaysideBattleground',
  'ArcheiaHarmonias',
];

test.each(ARENAS)('%s: every percent is at one place', (arena) => {
  for (let percent = -100; percent <= 100; percent += 5) {
    const { x, y } = pointAt(arena, percent);
    // The log is a bit off at the corners.
    const read = crystalPercent(arena, { x: x - 0.02, y: y - 0.02 });
    expect(read).toBeCloseTo(percent, 1);
  }
});
