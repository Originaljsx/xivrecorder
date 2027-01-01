import actions from './data/actions.json';
import arenas from './data/arenas.json';
import duties from './data/duties.json';
import jobs from './data/jobs.json';
import statuses from './data/statuses.json';
import worlds from './data/worlds.json';

type ById<T> = Readonly<Partial<Record<string, T>>>;

export type Action = {
  en: string;
  ja: string;
  /** Texture ID in the game's files. */
  icon: number;
  /** ClassJob ID. Missing for role and common actions. */
  job?: number;
  /** Seconds. */
  cast?: number;
  recast?: number;
  /** Yalms. */
  radius?: number;
  limitBreak?: boolean;
};

export type Status = { en: string; ja: string; icon: number; kind?: unknown };

export type Arena = keyof typeof arenas;
export type MatchType = 'Casual' | 'Ranked' | 'Custom';

export const ACTIONS: ById<Action> = actions;
export const STATUSES: ById<Status> = statuses;
export const JOBS: ById<{ abbr: string; en: string; ja: string }> = jobs;
export const WORLDS: ById<string> = worlds;
/** By ContentFinderCondition ID. */
export const DUTIES: ById<{
  map: string;
  type: string;
  /** InstanceContent ID. */
  content: number;
}> = duties;
export const ARENAS = arenas;

const TYPES: readonly MatchType[] = ['Casual', 'Custom', 'Ranked'];

/**
 * The type of a match by its InstanceContent ID. The two lowest ranked duties
 * of each arena have the same one as casual, and count as casual here.
 */
export const matchTypeOf = (content: number) =>
  TYPES.find((type) =>
    Object.values(DUTIES).some(
      (duty) => duty?.content === content && duty.type === type,
    ),
  );

const ARENA_NAMES: readonly Arena[] = [
  'Palaistra',
  'VolcanicHeart',
  'CloudNine',
  'ClockworkCastleTown',
  'RedSands',
  'BaysideBattleground',
  'ArcheiaHarmonias',
];

/** By TerritoryType ID. */
export const arenaOf = (territory: number) => {
  for (const arena of ARENA_NAMES) {
    const { territory: normal, custom } = ARENAS[arena];
    if (territory === normal) return { arena, custom: false };
    if (territory === custom) return { arena, custom: true };
  }
  return undefined;
};
