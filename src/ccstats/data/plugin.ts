/**
 * Puts the matches from the logs together with the plugin's. A match that both
 * have is one match: the log's, with the plugin's exact scores and ranks.
 */
import { arenaOf, isCrystalTracked, pointAt } from 'pvp-log';
import type { ActionSummary, Match, MatchTimeline, Replay } from '../types';
import { noSums } from './timeline';

/** The PC's clock can be off from the server's, which the log uses. */
const MAX_APART_MS = 5 * 60_000;
/** Shorter than any match, which has to end before the next one starts. */
const MAX_APART_S = 5;
/** Someone can leave before the end. */
const SAME_PLAYERS = 0.7;

const startOf = ({ matchStart, dutyStart = 0 }: Match) =>
  matchStart ?? dutyStart;

const namesOf = ({ teams }: Match) =>
  [teams.Astra, teams.Umbra].flatMap(
    (team) => team?.players.map((p) => p.name) ?? [],
  );

const isSame = (log: Match, plugin: Match) => {
  if (log.arena !== plugin.arena) return false;
  if (Math.abs(startOf(log) - startOf(plugin)) > MAX_APART_MS) return false;
  const { duration = 0 } = log;
  if (Math.abs(duration - (plugin.duration ?? duration)) > MAX_APART_S) {
    return false;
  }
  const names = new Set(namesOf(log));
  const others = namesOf(plugin);
  const shared = others.filter((name) => names.has(name)).length;
  return shared >= SAME_PLAYERS * Math.min(names.size, others.length);
};

/** Keeps the log's times, as its details have them too. */
const together = (log: Match, plugin: Match): Match => {
  const { id, dutyStart, matchStart, readBy, isShared } = log;
  const { duration } = plugin;
  const matchEnd =
    matchStart && duration ? matchStart + duration * 1000 : log.matchEnd;
  const hasScores = namesOf(plugin).length > 0;
  return {
    ...log,
    ...(hasScores && { ...plugin, estimated: false }),
    id,
    dutyStart,
    matchStart,
    matchEnd,
    readBy,
    isShared,
    isBookmarked: log.isBookmarked ?? plugin.isBookmarked,
    tags: log.tags ?? plugin.tags,
    plugin: {
      timelineId: plugin.timelineId ?? undefined,
      ahead: startOf(log) - startOf(plugin),
    },
  };
};

const alone = (match: Match): Match => ({
  ...match,
  plugin: { timelineId: match.timelineId ?? undefined, isAlone: true },
});

export const mergeMatches = (logs: Match[], plugins: Match[]) => {
  const left = new Set(plugins);
  const slotOf = (match: Match) => Math.floor(startOf(match) / MAX_APART_MS);
  const slots = new Map<number, Match[]>();
  for (const match of plugins) {
    const slot = slotOf(match);
    slots.set(slot, [...(slots.get(slot) ?? []), match]);
  }
  const merged = logs.map((log) => {
    const slot = slotOf(log);
    const apart = (match: Match) => Math.abs(startOf(match) - startOf(log));
    const [same] = [slot - 1, slot, slot + 1]
      .flatMap((near) => slots.get(near) ?? [])
      .filter((match) => left.has(match) && isSame(log, match))
      .sort((a, b) => apart(a) - apart(b));
    if (!same) return log;
    left.delete(same);
    return together(log, same);
  });
  return [...merged, ...[...left].map(alone)];
};

/** The plugin always knows where the crystal is, and the log doesn't. */
export const withPluginCrystal = (
  replay: Replay,
  { matchStart = replay.t0 }: Match,
  timeline: MatchTimeline | undefined,
  heightAt: (x: number, y: number) => number,
): Replay => {
  const points = timeline?.crystalPosition ?? [];
  const arena = arenaOf(replay.zone)?.arena;
  if (!points.length || !arena || isCrystalTracked(replay)) return replay;
  const offset = (replay.start ?? matchStart - replay.t0) - matchStart;
  const pos = points.flatMap(({ t, p }) => {
    const { x, y } = pointAt(arena, p);
    return [Math.max(0, t + offset), x, y, heightAt(x, y), 0];
  });
  return {
    ...replay,
    actors: replay.actors.map((a) =>
      a.kind === 'crystal' ? { ...a, pos } : a,
    ),
  };
};

/** The plugin's export doesn't have who the actions were on. */
const withSums = (rows: Partial<ActionSummary>[]) =>
  rows.map(
    (row): ActionSummary => ({
      ...noSums(),
      id: 0,
      casts: 0,
      on: {},
      ...row,
    }),
  );

export const fromPlugin = (timeline: MatchTimeline): MatchTimeline => ({
  ...timeline,
  actions: Object.fromEntries(
    Object.entries(timeline.actions).map(([name, rows]) => [
      name,
      withSums(rows),
    ]),
  ),
});

/** Adds what only the plugin knows, `ahead` ms later. */
export const mergeTimelines = (
  log: MatchTimeline,
  plugin: MatchTimeline,
  ahead: number,
): MatchTimeline => {
  const moved = <T extends { t: number }>(points: T[] = []) =>
    points.map((point) => ({ ...point, t: point.t + ahead }));
  const stamped = <T extends { timestamp: number }>(events: T[] | undefined) =>
    events?.map((e) => ({ ...e, timestamp: e.timestamp + ahead }));
  const teams = (from: MatchTimeline['teamProgress']) => ({
    Astra: moved(from.Astra),
    Umbra: moved(from.Umbra),
  });
  /** Times in every `width`th number. */
  const shifted = (track: number[], width: number) =>
    track.map((v, i) => (i % width ? v : v + ahead));
  return {
    ...log,
    crystalPosition: moved(plugin.crystalPosition),
    teamProgress: teams(plugin.teamProgress),
    teamMidProgress: teams(plugin.teamMidProgress),
    pickups: stamped(plugin.pickups) ?? log.pickups,
    arenaEvents: stamped(plugin.arenaEvents) ?? log.arenaEvents,
    markers:
      plugin.markers?.map((marker) => ({
        ...marker,
        start: marker.start + ahead,
        end: marker.end + ahead,
        ...(marker.path && { path: shifted(marker.path, 3) }),
      })) ?? log.markers,
    ...(plugin.limitGauge && {
      limitGauge: Object.fromEntries(
        Object.entries(plugin.limitGauge).map(([name, track]) => [
          name,
          shifted(track, 2),
        ]),
      ),
    }),
  };
};
