import type {
  CCLogStats,
  PvpStatsMatch,
  PvpStatsTimeline,
  TeamName,
} from 'main/types';

const ALL_TEAMS: Record<TeamName, boolean> = { Astra: true, Umbra: true };

/** What's chosen in the tabs of a match window. */
export const DEFAULT_VIEW = {
  shares: false,
  teamTotals: true,
  teams: ALL_TEAMS,
  events: {
    map: true,
    ko: true,
    lb: true,
    kills: true,
    deaths: true,
    lbUses: true,
    lbAffected: true,
    defensive: true,
    control: false,
    hinder: false,
    guard: false,
    guardCrack: true,
    vulnerability: false,
    amplification: true,
    kits: true,
    arena: true,
  },
  search: '',
  onImpact: true,
  knockoutIcons: true,
  limitBreakIcons: true,
  /** "Name World" */
  source: 'ALL',
  combine: true,
};

export type View = typeof DEFAULT_VIEW;

export type TabProps = {
  match: PvpStatsMatch;
  timeline: PvpStatsTimeline;
  /** Null if no log covers the match, undefined while loading. */
  log: CCLogStats | null | undefined;
  view: View;
  change: (changes: Partial<View>) => void;
};
