/** The plugin's settings, with its defaults. */
import { useSyncExternalStore } from 'react';
import { parseJson } from '../trust';

export const DEFAULT_COLORS = {
  header: '#ffff66',
  favorite: '#ffff66',
  win: '#00cc22',
  loss: '#ff0000',
  other: '#b3b3b3',
  localPlayer: '#ffff66',
  playerTeam: '#0099ff',
  enemyTeam: '#b40000',
  tank: '#0099ff',
  healer: '#00cc22',
  melee: '#b40000',
  ranged: '#ffb500',
  caster: '#e268a8',
  statHigh: '#00ff00',
  statLow: '#ff0000',
  playerRowText: '#ffffff',
  teamRowText: '#ffffff',
};
export type ColorKey = keyof typeof DEFAULT_COLORS;

/** Player aliases, "Name World". */
export type PlayerLink = { main: string; linked: string; isUnlink: boolean };

export const DEFAULT_SETTINGS = {
  stretchColumns: false,
  filterHeight: 250,
  colorScaleStats: true,
  showBackgroundImage: true,
  playerTeamLeft: false,
  anchorTeamStats: true,
  teamRowAlpha: 0.6,
  playerRowAlpha: 0.3,
  colors: DEFAULT_COLORS,

  playerLinking: true,
  manualLinking: true,
  links: new Array<PlayerLink>(),

  advancedScoreboard: false,
  showKnockoutResources: true,
  mitigationCountsGuard: true,
  healingCountsRecuperate: true,
  damageCountsAmplification: false,
  damageCountsShields: false,

  replayView: '2D' as '2D' | 'Simple 2D' | '3D',
};
export type Settings = typeof DEFAULT_SETTINGS;

const KEY = 'ccstats.settings';

const load = (): Settings => {
  const saved = parseJson<Partial<Settings>>(localStorage.getItem(KEY) ?? '{}');
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    colors: { ...DEFAULT_COLORS, ...saved.colors },
  };
};

let settings = load();
const listeners = new Set<() => void>();

export const getSettings = () => settings;

export const changeSettings = (changes: Partial<Settings>) => {
  settings = { ...settings, ...changes };
  localStorage.setItem(KEY, JSON.stringify(settings));
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useSettings = () => useSyncExternalStore(subscribe, getSettings);

export type Flag = {
  [K in keyof Settings]: Settings[K] extends boolean ? K : never;
}[keyof Settings];

export const useFlag = (flag: Flag) =>
  [
    useSettings()[flag],
    (on: boolean) => changeSettings({ [flag]: on }),
  ] as const;
