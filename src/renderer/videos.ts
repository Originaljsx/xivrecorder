import type { Settings } from 'config/settings';
import { t, type Phrase } from 'localisation/translations';
import { arenas, ffxivJobs } from 'main/constants';
import { matchPlayers } from 'ccstats/stats/match';
import type { Match, MatchPlayer, MatchTimeline } from 'ccstats/types';
import type { RawCombatant, RendererVideo } from 'main/types';
import { VideoCategory } from 'types/VideoCategory';
import { trust } from 'utils/trust';

export const categoryLabel = (category: VideoCategory) => {
  if (category === VideoCategory.Manual) return t('VideoCategoryManualLabel');
  if (category === VideoCategory.Clips) return t('VideoCategoryClipsLabel');
  return category;
};

const pad = (n: number) => String(n).padStart(2, '0');

export const mmSs = (seconds: number) => {
  const rounded = Math.round(seconds);
  return `${pad(Math.floor(rounded / 60))}:${pad(rounded % 60)}`;
};

export const duration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  return hours ? `${pad(hours)}:${mmSs(seconds % 3600)}` : mmSs(seconds);
};

export const isCC = (video: RendererVideo) =>
  [video.category, video.parentCategory].includes(
    VideoCategory.CrystallineConflict,
  );

export const recordedAt = (video: RendererVideo) =>
  video.clippedAt || video.start || video.mtime;

export const nameOf = (video: RendererVideo) => video.player?._name ?? '';

export const jobName = ({ _jobId = 0 }: RawCombatant) =>
  ffxivJobs[_jobId]?.abbreviation ?? '???';

const ROLE_COLORS = { tank: '#3d5a80', healer: '#2d6a4f', dps: '#9d0208' };

export const jobColor = ({ _jobId = 0 }: RawCombatant) => {
  const job = ffxivJobs[_jobId];
  return job ? ROLE_COLORS[job.role] : '#999999';
};

/** Recordings of the same match by different players, sorted by name. */
export const viewpoints = (video: RendererVideo) =>
  [video, ...video.multiPov].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));

const canGroup = ({ category }: RendererVideo) =>
  category !== VideoCategory.Clips && category !== VideoCategory.Manual;

const isSameMatch = (a: RendererVideo, b: RendererVideo) =>
  a.uniqueHash !== undefined &&
  a.uniqueHash === b.uniqueHash &&
  a.start !== undefined &&
  b.start !== undefined &&
  Math.abs(a.start - b.start) <= 60_000 &&
  canGroup(a) &&
  canGroup(b);

/** One video per match, with the other viewpoints in `multiPov`. */
export const groupVideos = (videos: RendererVideo[]) => {
  const groups: RendererVideo[] = [];
  for (const video of videos) {
    const group = groups.find((g) => isSameMatch(g, video));
    if (group) group.multiPov.push(video);
    else groups.push({ ...video, multiPov: [] });
  }
  return groups.sort((a, b) => recordedAt(b) - recordedAt(a));
};

const ICON_COLOR = '#bb4420';

type FilterIcon =
  | 'win'
  | 'loss'
  | 'starred'
  | 'notStarred'
  | 'tagged'
  | 'map'
  | '';

export type Filter = { label: string; icon: FilterIcon; color: string };

/** Sorted by `order`. The tag input only takes text. */
const encode = (
  order: number,
  label: string,
  icon: FilterIcon,
  color = ICON_COLOR,
) => ({
  label,
  value: [String(order).padStart(3, '0'), label, icon, color].join('|'),
});

export const decodeFilter = (value: unknown): Filter => {
  const [, label = '', icon = '', color = ''] = String(value).split('|');
  return { label, icon: trust<FilterIcon>(icon), color };
};

const filtersOf = (video: RendererVideo) => {
  const { player, zoneName, zoneID = 0, combatants } = video;
  const arena = arenas[zoneID];
  const filters = [
    video.isProtected
      ? encode(101, t('Starred'), 'starred')
      : encode(101, t('NotStarred'), 'notStarred'),
  ];
  if (isCC(video)) {
    filters.push(
      video.result
        ? encode(50, t('Win'), 'win')
        : encode(50, t('Loss'), 'loss'),
    );
    if (arena) filters.push(encode(203, arena.name, 'map'));
  }
  if (video.tag) filters.push(encode(102, t('Tagged'), 'tagged'));
  if (zoneName) filters.push(encode(202, zoneName, 'map'));
  if (player?._name) {
    filters.push(encode(200, player._name, '', jobColor(player)));
  }
  for (const combatant of combatants) {
    if (!combatant._name) continue;
    const color = jobColor(combatant);
    filters.push(encode(200, combatant._name, '', color));
    filters.push(encode(201, jobName(combatant), '', color));
  }
  return filters;
};

/** Everything the videos can be filtered by. */
export const allFilters = (groups: RendererVideo[]) => {
  const filters = groups.flatMap(viewpoints).flatMap(filtersOf);
  return [...new Map(filters.map((f) => [f.label, f])).values()].sort((a, b) =>
    a.value.localeCompare(b.value),
  );
};

export const matchesFilters = (group: RendererVideo, values: unknown[]) => {
  const own = new Set<unknown>(
    viewpoints(group)
      .flatMap(filtersOf)
      .map((f) => f.value),
  );
  return values.every((value) => own.has(value));
};

const LIMIT_BREAKS: Partial<Record<number, string>> = {
  29069: 'Phalanx',
  29083: 'Primal Scream',
  29097: 'Eventide',
  29130: 'Relentless Rush',
  29131: 'Terminal Trigger',
  29469: 'Terminal Trigger',
  29230: 'Afflatus Purgation',
  41502: 'Seraphism',
  29255: 'Celestial River',
  29266: 'Mesotes',
  29267: 'Mesotes',
  29485: 'Meteodrive',
  29497: 'Sky High',
  29498: 'Sky Shatter',
  29499: 'Sky Shatter',
  29515: 'Seiton Tenchu',
  29516: 'Seiton Tenchu',
  29537: 'Zantetsuken',
  29553: 'Tenebrae Lemurum',
  39190: 'World-swallower',
  29401: 'Final Fantasia',
  29415: "Marksman's Spite",
  29432: 'Contradance',
  29662: 'Soul Resonance',
  29673: 'Summon Bahamut',
  29675: 'Megaflare',
  29678: 'Summon Phoenix',
  29680: 'Everlasting Flight',
  41498: 'Southern Cross',
  39215: 'Advent of Chocobastion',
};

const limitBreakName = (id: number) => LIMIT_BREAKS[id] ?? `Limit Break #${id}`;

const SPECIAL_EVENTS: Partial<Record<string, string>> = {
  VolcanicHeart: 'Igneous matter spews forth!',
  CloudNine: 'The winds whip and churn!',
  ClockworkCastleTown: 'The pneumatic parade is underway!',
  RedSands: 'The desert heat intensifies!',
};

const specialEventName = (arena = '') =>
  SPECIAL_EVENTS[arena] ?? 'Special map event occurred';

export type Side = 'own' | 'friendly' | 'enemy' | 'neutral';

export type Marker = {
  /** Epoch ms. */
  at: number;
  text: string;
} & (
  | { kind: 'death' | 'kill' }
  | { kind: 'limitBreak'; side: Side; ghosted: boolean }
  | { kind: 'event'; side: Side }
);

/** The numbers saved in the settings are indexes in these. */
export const DEATH_MARKERS = ['None', 'Own', 'All'] as const satisfies Phrase[];
export const LIMIT_BREAK_MARKERS = ['None', 'Own', 'Team', 'All'] as const;

export const startOf = (video: RendererVideo) => video.date || video.start || 0;

const deathMarkers = (video: RendererVideo, shown: number): Marker[] => {
  const mode = DEATH_MARKERS[shown] ?? 'None';
  if (mode === 'None') return [];
  const own = nameOf(video);
  const deaths = (video.deaths ?? []).map((d) => ({
    ...d,
    at: new Date(d.timestamp).getTime(),
  }));
  return [
    ...deaths
      .filter((d) => mode === 'All' || d.name === own)
      .map(({ at, name }) => ({
        at,
        text: `${t('Death')} (${name})`,
        kind: 'death' as const,
      })),
    ...deaths
      .filter((d) => own && d.killerName === own)
      .map(({ at, name }) => ({
        at,
        text: `Kill (${name})`,
        kind: 'kill' as const,
      })),
  ];
};

const TEAMS = ['Astra', 'Umbra'] as const;

const findPlayer = (match: Match, name: string): MatchPlayer | undefined =>
  TEAMS.flatMap((team) => match.teams[team]?.players ?? []).find(
    (p) => p.name === name,
  );

const SHOWN_SIDES: Record<(typeof LIMIT_BREAK_MARKERS)[number], Side[]> = {
  None: [],
  Own: ['own'],
  Team: ['own', 'friendly'],
  All: ['own', 'friendly', 'enemy'],
};

const limitBreakMarkers = (
  match: Match,
  timeline: MatchTimeline,
  own: string,
  shown: number,
): Marker[] => {
  const sides = SHOWN_SIDES[LIMIT_BREAK_MARKERS[shown] ?? 'None'];
  return timeline.limitBreaks
    .map((lb) => {
      const actor = findPlayer(match, lb.actor);
      const friendly = match.localTeam && actor?.team === match.localTeam;
      const others: Side = friendly ? 'friendly' : 'enemy';
      const side: Side = lb.actor === own ? 'own' : others;
      const { length } = lb.targets;
      const text = [
        lb.actor,
        actor?.job ? ` (${actor.job})` : '',
        `: ${limitBreakName(lb.actionId)}`,
        length ? ` → ${lb.targets.slice(0, 3).join(', ')}` : '',
        length > 3 ? ` +${length - 3}` : '',
        lb.ghosted ? ' [ghosted]' : '',
      ].join('');
      const { timestamp: at, ghosted } = lb;
      return { at, text, kind: 'limitBreak' as const, side, ghosted };
    })
    .filter((marker) => sides.includes(marker.side));
};

/** Seconds of regular time. */
const OVERTIME = 300;

const eventMarkers = (match: Match, timeline: MatchTimeline): Marker[] => {
  const { matchStart, duration: length = 0 } = match;
  const events = timeline.mapEvents.map(
    ({ timestamp, type }): Marker => ({
      at: timestamp,
      text: type === 'SpecialEvent' ? specialEventName(match.arena) : type,
      kind: 'event',
      side: 'neutral',
    }),
  );
  for (const team of TEAMS) {
    const breach = timeline.teamMidProgress[team]?.find(({ p }) => p >= 100);
    if (!breach) continue;
    events.push({
      at: breach.t,
      text: `${team} breached checkpoint`,
      kind: 'event',
      side: match.localTeam === team ? 'friendly' : 'enemy',
    });
  }
  if (match.isOvertime && length > OVERTIME && matchStart) {
    events.push({
      at: matchStart + OVERTIME * 1000,
      text: 'Overtime started',
      kind: 'event',
      side: 'neutral',
    });
  }
  return events;
};

type MarkerSettings = Pick<
  Settings,
  'deathMarkers' | 'limitBreakMarkers' | 'matchEventMarkers'
>;

/** What the settings show below the progress bar of a video. */
export const markersOf = (
  video: RendererVideo,
  settings: MarkerSettings,
  timeline?: MatchTimeline,
): Marker[] => {
  if (video.category === VideoCategory.Clips || !startOf(video)) return [];
  const markers = deathMarkers(video, settings.deathMarkers);
  const match = video.pvpStats;
  if (!match || !timeline) return markers;
  return [
    ...markers,
    ...limitBreakMarkers(
      match,
      timeline,
      nameOf(video),
      settings.limitBreakMarkers,
    ),
    ...(settings.matchEventMarkers ? eventMarkers(match, timeline) : []),
  ];
};

/** Max difference in start time. */
const MATCH_WINDOW = 2 * 60 * 1000;

const closest = <T>(all: T[], differenceOf: (item: T) => number) =>
  all
    .map((item) => ({ item, difference: differenceOf(item) }))
    .filter(({ difference }) => difference <= MATCH_WINDOW)
    .sort((a, b) => a.difference - b.difference)[0]?.item;

const isSameZone = (match: Match, { zoneID }: RendererVideo) =>
  !zoneID || !match.territoryId || zoneID === match.territoryId;

const difference = (match: Match, video: RendererVideo) =>
  Math.abs(startOf(video) - (match.matchStart ?? match.dutyStart ?? 0));

/** The recording of a match. */
export const findVideo = (match: Match, videos: RendererVideo[]) =>
  closest(
    videos.filter((video) => isSameZone(match, video)),
    (video) => difference(match, video),
  );

/** With the match it's of, which knows the result and the teams for sure. */
export const withMatch = (
  video: RendererVideo,
  matches: Match[],
): RendererVideo => {
  if (!isCC(video) || !startOf(video)) return video;
  const { pvpStats, player } = video;
  const saved = pvpStats && {
    ...pvpStats,
    plugin: { timelineId: undefined, isAlone: true },
  };
  const found = closest(
    matches.filter((m) => isSameZone(m, video)),
    (m) => difference(m, video),
  );
  const match = found?.estimated ? (saved ?? found) : (found ?? saved);
  if (!match) return video;
  const { localTeam, winner } = match;
  const isKnown = localTeam && winner !== 'Unknown';
  const numbers = { Astra: 1, Umbra: 2 };
  const teamOf = new Map(
    matchPlayers(match).map((p) => [p.name, numbers[p.team]]),
  );
  const withTeam = (c: RawCombatant): RawCombatant => ({
    ...c,
    _teamId: teamOf.get(c._name ?? '') ?? c._teamId,
  });
  return {
    ...video,
    pvpStats: match,
    combatants: video.combatants.map(withTeam),
    ...(player && { player: withTeam(player) }),
    ...(isKnown && { result: winner === localTeam }),
  };
};
