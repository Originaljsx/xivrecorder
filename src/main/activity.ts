import crypto from 'crypto';
import { VideoCategory } from '../types/VideoCategory';
import type { Metadata, PlayerDeathType, RawCombatant } from './types';

/** Something being recorded. */
export type Activity = {
  start: Date;
  /** Seconds to keep recording after the end. */
  overrun: number;
  /** Seconds to include from before the start. */
  lead: number;
  playerId?: string;
  /** By entity id. */
  combatants: Map<string, RawCombatant>;
  deaths: PlayerDeathType[];
} & (
  | {
      category: VideoCategory.CrystallineConflict;
      zoneID: number;
      zoneName: string;
      custom: boolean;
    }
  | {
      category: VideoCategory.Raids;
      zoneID: number;
      zoneName: string;
      pull: number;
    }
  | { category: VideoCategory.Manual }
);

export type Outcome = { end: Date; result: boolean; resultSource?: string };

/** The same for everyone who recorded the activity. */
const uniqueHash = (activity: Activity, result: boolean) => {
  const names = [...activity.combatants.values()]
    .flatMap((c) => c._name || [])
    .sort();
  return crypto
    .createHash('md5')
    .update(`${activity.category} ${result}${names.join(' ')}`)
    .digest('hex');
};

const playerOf = (activity: Activity) =>
  activity.playerId ? activity.combatants.get(activity.playerId) : undefined;

export const fileNameOf = (activity: Activity) => {
  const player = playerOf(activity)?._name ?? 'Unknown';
  switch (activity.category) {
    case VideoCategory.CrystallineConflict: {
      const type = activity.custom ? 'Custom CC' : 'CC Match';
      return `${player} - ${activity.zoneName} - ${type}`;
    }
    case VideoCategory.Raids:
      return `${player} - ${activity.zoneName} - Pull ${activity.pull}`;
    case VideoCategory.Manual:
      return 'Manual Recording';
  }
};

export const metadataOf = (activity: Activity, outcome: Outcome): Metadata => {
  const { category, overrun, start } = activity;
  const { end, result, resultSource } = outcome;
  const base = {
    category,
    overrun,
    duration: (end.getTime() - start.getTime()) / 1000 + overrun,
    date: start.getTime(),
    uniqueHash: uniqueHash(activity, result),
  };
  if (category === VideoCategory.Manual) {
    return { ...base, result: true, deaths: [], combatants: [] };
  }
  return {
    ...base,
    result,
    resultSource,
    zoneID: activity.zoneID,
    zoneName: activity.zoneName,
    deaths: activity.deaths,
    combatants: [...activity.combatants.values()],
    player: playerOf(activity),
    tag: category === VideoCategory.Raids ? `Pull ${activity.pull}` : undefined,
  };
};
