/** The filters above the tabs, with the plugin's names and rules. */
import periods from '../data/periods.json';
import type { Match, MatchPlayer } from '../types';
import { isNamed } from './links';
import {
  aliasOf,
  getJob,
  localPlayer,
  matchPlayers,
  matchResult,
  matchTime,
  ROLES,
} from './match';

export const QUEUES = ['Casual', 'Ranked', 'Custom', 'Unknown'] as const;
type Queue = (typeof QUEUES)[number];
export const TIERS = [
  'None',
  'Bronze',
  'Silver',
  'Gold',
  'Platinum',
  'Diamond',
  'Crystal',
  'Omega',
  'Ultima',
] as const;
type Tier = (typeof TIERS)[number];
export const TIME_RANGES = [
  'Past 24 hours',
  'Past 7 days',
  'This month',
  'Last month',
  'This year',
  'Last year',
  'All-time',
  'By ranked season',
  'By expansion',
  'By patch',
  'Custom',
] as const;
type TimeRange = (typeof TIME_RANGES)[number];
export const RELATIONS = ['BEFORE', 'SINCE', 'DURING', 'AFTER'] as const;
export const RESULTS = ['Any', 'Win', 'Loss', 'Other'] as const;
export const SIDES = ['Any Side', 'Teammate', 'Opponent'] as const;
export const DURATIONS = ['≥', '＜'] as const;
export const TAG_LOGIC = ['AND', 'OR', 'NAND', 'NOR'] as const;

type Period = { name: string; start: string; end?: string };

/** What each range that names a period chooses from. */
export const PERIODS = {
  'By ranked season': periods.season,
  'By expansion': periods.expansion,
  'By patch': periods.patch,
} satisfies Partial<Record<TimeRange, Period[]>>;
export type PeriodRange = keyof typeof PERIODS;

export const isPeriodRange = (range: TimeRange): range is PeriodRange =>
  range in PERIODS;

export type PeriodChoice = {
  relation: (typeof RELATIONS)[number];
  name: string;
};

export type CCFilters = {
  queues: Record<Queue, boolean>;
  tierLow: Tier;
  tierHigh: Tier;
  arena: string;
  time: TimeRange;
  periods: Record<PeriodRange, PeriodChoice>;
  /** As typed, for Custom. */
  start: string;
  end: string;
  currentPlayerOnly: boolean;
  localJob: string;
  otherPlayer: string;
  otherSide: (typeof SIDES)[number];
  otherJob: string;
  result: (typeof RESULTS)[number];
  duration: (typeof DURATIONS)[number];
  /** "m:ss" */
  durationValue: string;
  favoritesOnly: boolean;
  tags: string;
  tagLogic: (typeof TAG_LOGIC)[number];
  partialTags: boolean;
  includeSpectated: boolean;
  recordedOnly: boolean;
};

const newest = (range: PeriodRange) => PERIODS[range].at(-1)?.name ?? '';

export const DEFAULT_FILTERS: CCFilters = {
  queues: { Casual: true, Ranked: true, Custom: true, Unknown: true },
  tierLow: 'None',
  tierHigh: 'Ultima',
  arena: 'All',
  time: 'All-time',
  periods: {
    'By ranked season': {
      relation: 'DURING',
      name: newest('By ranked season'),
    },
    'By expansion': { relation: 'DURING', name: newest('By expansion') },
    'By patch': { relation: 'SINCE', name: newest('By patch') },
  },
  start: '',
  end: '',
  currentPlayerOnly: false,
  localJob: 'All Jobs',
  otherPlayer: '',
  otherSide: 'Any Side',
  otherJob: 'Any Job',
  result: 'Any',
  duration: '≥',
  durationValue: '0:00',
  favoritesOnly: false,
  tags: '',
  tagLogic: 'AND',
  partialTags: false,
  includeSpectated: true,
  recordedOnly: false,
};

/** The others start over each time, as in the plugin. */
export const remembered = ({
  queues,
  time,
  periods: chosen,
  start,
  end,
  currentPlayerOnly,
  localJob,
  includeSpectated,
}: CCFilters): Partial<CCFilters> => ({
  queues,
  time,
  periods: chosen,
  start,
  end,
  currentPlayerOnly,
  localJob,
  includeSpectated,
});

const DAY = 86_400_000;

const isInPeriod = (t: number, range: PeriodRange, chosen: PeriodChoice) => {
  const all: Period[] = PERIODS[range];
  const period = all.find(({ name }) => name === chosen.name);
  if (!period) return true;
  const start = Date.parse(period.start);
  const end = period.end ? Date.parse(period.end) : Infinity;
  return {
    BEFORE: t < start,
    SINCE: t >= start,
    DURING: t >= start && t < end,
    AFTER: t > end,
  }[chosen.relation];
};

const isInCustom = (t: number, { start, end }: CCFilters) => {
  const [from, to] = [Date.parse(start), Date.parse(end)];
  return !(t <= from) && !(t >= to);
};

/** Months and years go by UTC. */
const isIn = (f: CCFilters, t: number) => {
  if (isPeriodRange(f.time)) return isInPeriod(t, f.time, f.periods[f.time]);
  if (f.time === 'Custom') return isInCustom(t, f);
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = (offset: number) => Date.UTC(year, now.getUTCMonth() + offset);
  const ranges: Record<typeof f.time, [from: number, to?: number]> = {
    'Past 24 hours': [Date.now() - DAY],
    'Past 7 days': [Date.now() - 7 * DAY],
    'This month': [month(0)],
    'Last month': [month(-1), month(0)],
    'This year': [Date.UTC(year, 0)],
    'Last year': [Date.UTC(year - 1, 0), Date.UTC(year, 0)],
    'All-time': [-Infinity],
  };
  const [from, to = Infinity] = ranges[f.time];
  return t >= from && t < to;
};

const queueOf = ({ matchType }: Match) =>
  QUEUES.find((queue) => queue === matchType) ?? 'Unknown';

const tierIndex = (tier = '') => TIERS.findIndex((name) => name === tier);

/** By the highest ranked player. */
const hasTier = (match: Match, { tierLow, tierHigh }: CCFilters) => {
  if (match.matchType !== 'Ranked') return true;
  const highest = Math.max(
    ...matchPlayers(match).map((p) => tierIndex(p.rankTier)),
  );
  const bounds = [tierIndex(tierLow), tierIndex(tierHigh)];
  return (
    highest < 0 ||
    (highest >= Math.min(...bounds) && highest <= Math.max(...bounds))
  );
};

const hasLocalJob = (match: Match, wanted: string) => {
  const job = getJob(localPlayer(match)?.job);
  return ROLES.some((role) => role === wanted)
    ? job?.role === wanted
    : job?.abbr === wanted;
};

/** If a player fits the "Player" filter. */
export const isOtherPlayer = (match: Match, p: MatchPlayer, f: CCFilters) =>
  isNamed(aliasOf(p), f.otherPlayer.toLowerCase()) &&
  (f.otherJob === 'Any Job' || p.job === f.otherJob) &&
  (f.otherSide === 'Any Side' ||
    (p.team === match.localTeam) === (f.otherSide === 'Teammate'));

const hasOtherPlayer = (match: Match, f: CCFilters) =>
  matchPlayers(match).some((p) => isOtherPlayer(match, p, f));

/** NaN while it's being typed. */
const parseDuration = (text: string) => {
  const [, minutes, seconds] = /^(\d+):(\d\d)$/.exec(text.trim()) ?? [];
  return Number(minutes) * 60 + Number(seconds);
};

const hasDuration = ({ duration }: Match, f: CCFilters) => {
  const wanted = parseDuration(f.durationValue);
  if (duration === undefined || Number.isNaN(wanted)) return true;
  const isLonger = Math.floor(duration) >= wanted;
  return isLonger === (f.duration === '≥');
};

export const splitTags = (tags = '') =>
  tags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);

const hasTags = (match: Match, { tags, tagLogic, partialTags }: CCFilters) => {
  const wanted = splitTags(tags.toLowerCase());
  if (!wanted.length) return true;
  const own = splitTags(match.tags?.toLowerCase());
  const has = (tag: string) =>
    own.some((mine) => (partialTags ? mine.includes(tag) : mine === tag));
  return {
    AND: wanted.every(has),
    OR: wanted.some(has),
    NAND: !wanted.every(has),
    NOR: !wanted.some(has),
  }[tagLogic];
};

export const filterMatches = (
  matches: Match[],
  f: CCFilters,
  currentPlayer?: string,
  isRecorded: (match: Match) => boolean = () => true,
) =>
  matches.filter(
    (m) =>
      f.queues[queueOf(m)] &&
      hasTier(m, f) &&
      (f.arena === 'All' || m.arena === f.arena) &&
      isIn(f, matchTime(m)) &&
      (!f.currentPlayerOnly || m.localPlayer === currentPlayer) &&
      (f.localJob === 'All Jobs' || hasLocalJob(m, f.localJob)) &&
      hasOtherPlayer(m, f) &&
      (f.result === 'Any' || matchResult(m) === f.result.toUpperCase()) &&
      hasDuration(m, f) &&
      (!f.favoritesOnly || m.isBookmarked) &&
      hasTags(m, f) &&
      (f.includeSpectated || m.localTeam) &&
      (!f.recordedOnly || isRecorded(m)),
  );
