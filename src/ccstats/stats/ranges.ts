import type { BoardKey, DerivedKey } from './compute';
import type { Range } from './match';

/** Red to green, from the plugin. Boards are per match. */
export const RANGES: Record<BoardKey | DerivedKey | 'contrib', Range> = {
  kills: [1, 4],
  deaths: [1, 3],
  assists: [4, 8],
  killsAndAssists: [5, 12],
  damageDealt: [450_000, 850_000],
  damageTaken: [450_000, 850_000],
  hpRestored: [350_000, 1_000_000],
  timeOnCrystal: [35, 110],
  contrib: [0.15, 0.25],
  kda: [1, 8],
  killParticipation: [0.6, 0.9],
  damagePerKA: [60_000, 120_000],
  damagePerLife: [190_000, 400_000],
  damageTakenPerLife: [150_000, 320_000],
  hpRestoredPerLife: [120_000, 600_000],
};

const AVERAGE_MINUTES = 5;

export const perMinute = ([low, high]: Range): Range => [
  low / AVERAGE_MINUTES,
  high / AVERAGE_MINUTES,
];
