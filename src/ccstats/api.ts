/** The saved matches, and what the pages need from the main process. */
import type { LogMatch } from 'pvp-log';
import { api as host, on } from 'renderer/ipc';
import {
  pack,
  READER_VERSION,
  readMatch,
  withoutGuesses,
  withoutOldCrystal,
  type Details,
  type Seen,
} from './data/build';
import { fromPlugin, mergeMatches, mergeTimelines } from './data/plugin';
import {
  withCrystalOf,
  type GameCrystal,
  type GameKit,
  type GameResults,
} from './data/results';
import { buildStats } from './data/stats';
import { parseJson } from './trust';
import type { Match, MatchStats } from './types';

/** A match that was read, and its details as they're saved. */
export type ReadMatch = { match: Match; details: ArrayBuffer };

const MATCHES = 'matches.json';
const detailsFile = (id: string) => `details/${id}.json.gz`;

const readMatches = async (): Promise<Match[]> => {
  const bytes = await host.readFile(MATCHES);
  const all: Match[] = bytes ? parseJson(new TextDecoder().decode(bytes)) : [];
  return all.map(withoutGuesses);
};

let matches: Promise<Match[]> | undefined;
const listeners = new Set<() => void>();

const saveMatches = async (next: Match[]) => {
  matches = Promise.resolve(next);
  await host.writeFile(MATCHES, new TextEncoder().encode(JSON.stringify(next)));
  listeners.forEach((listener) => listener());
};

const unpack = async (
  bytes: ArrayBuffer | Uint8Array<ArrayBuffer>,
): Promise<Details> => {
  const json = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return parseJson(await new Response(json).text());
};

const readDetails = async (id: string): Promise<Details> => {
  const bytes = await host.readFile(detailsFile(id));
  return bytes ? withoutOldCrystal(await unpack(new Uint8Array(bytes))) : {};
};

/** From the plugin's database. */
let plugin: { version: string; matches: Match[] } = {
  version: '',
  matches: [],
};

/** Looks for new matches in it. */
const refreshPlugin = async () => {
  const changed = await host.getPluginMatches(plugin.version);
  if (!changed) return;
  plugin = changed;
  listeners.forEach((listener) => listener());
};

const getPluginTimeline = async (id: string | undefined) => {
  const timeline = id && (await host.getPluginTimeline(id));
  return timeline ? fromPlugin(timeline) : undefined;
};

const readTimeline = async ({ id, timeline, plugin: known }: Match) => {
  // Saved with a video by an older version.
  if (timeline) return fromPlugin(timeline);
  if (known?.isAlone) return getPluginTimeline(known.timelineId);
  const [{ timeline: log }, other] = await Promise.all([
    detailsOf(id),
    getPluginTimeline(known?.timelineId),
  ]);
  return log && other ? mergeTimelines(log, other, known?.ahead ?? 0) : log;
};

/** With the ones from the plugin. */
const getAllMatches = async () =>
  mergeMatches(await getMatches(), plugin.matches);

/** The open match is asked for by several tabs. */
let latest: { id: string; details: Promise<Details> } | undefined;
const detailsOf = (id: string) => {
  if (latest?.id !== id) latest = { id, details: readDetails(id) };
  return latest.details;
};

const getMatches = () => {
  matches ??= readMatches();
  return matches;
};

const SEEN = 'seen.json';
/** How many are kept. The app can close before the log has the match. */
const KEPT = { results: 100, kits: 300, crystals: 10 };

const readSeen = async (): Promise<Seen> => {
  const empty = { results: [], kits: [], crystals: [] };
  const bytes = await host.readFile(SEEN);
  if (!bytes) return empty;
  try {
    return { ...empty, ...parseJson<Seen>(new TextDecoder().decode(bytes)) };
  } catch {
    return empty;
  }
};

let allSeen: Promise<Seen> | undefined;
const getSeen = () => {
  allSeen ??= readSeen();
  return allSeen;
};

const keep = async (found: GameResults | GameKit | GameCrystal) => {
  const seen = await getSeen();
  if ('kit' in found) {
    seen.kits = [...seen.kits, found].slice(-KEPT.kits);
    return;
  }
  if ('crystal' in found)
    seen.crystals = [...seen.crystals, found].slice(-KEPT.crystals);
  else seen.results = [...seen.results, found].slice(-KEPT.results);
  const bytes = new TextEncoder().encode(JSON.stringify(seen));
  await host.writeFile(SEEN, bytes);
};

/** One at a time, so that none is lost. */
let saving: Promise<unknown> = Promise.resolve();
const save = (change: () => Promise<void>) => {
  saving = saving
    .then(change)
    .catch((error: unknown) => console.warn('Not saved:', error));
  return saving;
};

const SAME_MATCH_MS = 30_000;

/** The saved match that `match` is, if it's known. */
const knownAs = (known: Match[], match: Match) =>
  // ACT and IINACT can have the same match a moment apart.
  known.find(
    (m) =>
      m.arena === match.arena &&
      Math.abs((m.matchStart ?? 0) - (match.matchStart ?? 0)) < SAME_MATCH_MS,
  );

/** The kits and the crystal the game told about aren't in every log. */
const withOldSeen = async (id: string, details: ArrayBuffer) => {
  const before = await readDetails(id);
  const { pickups = [] } = before.timeline ?? {};
  const hasCrystal = before.replay?.hasGameCrystal;
  if (!pickups.length && !hasCrystal) return details;
  const next = await unpack(details);
  const { timeline } = next;
  if (!timeline) return details;
  const hasMore = pickups.length > (timeline.pickups?.length ?? 0);
  const all = hasMore ? { ...next, timeline: { ...timeline, pickups } } : next;
  return pack(hasCrystal ? withCrystalOf(all, before) : all);
};

/** What's saved for a match that was read, if it's any better than before. */
const betterOf = (before: Match | undefined, match: Match) => {
  if (!before) return match;
  const isNewer = before.readBy !== match.readBy;
  if (!match.estimated) return before.estimated ? match : undefined;
  if (!isNewer) return undefined;
  return before.estimated ? match : { ...before, readBy: match.readBy };
};

const addMatches = async (found: ReadMatch[]) => {
  let known = await getMatches();
  const files: Promise<unknown>[] = [];
  for (const { match, details } of found) {
    const before = knownAs(known, match);
    const better = betterOf(before, match);
    if (!better) continue;
    const { id = match.id, isBookmarked, tags } = before ?? {};
    const packed = before ? await withOldSeen(id, details) : details;
    files.push(host.writeFile(detailsFile(id), new Uint8Array(packed)));
    if (latest?.id === id) latest = undefined;
    known = known.filter((m) => m !== before);
    known.push({ ...better, id, isBookmarked, tags });
  }
  if (!files.length) return;
  await Promise.all(files);
  await saveMatches(known);
};

export const api = {
  /** What was read from the logs. */
  getMatches,
  getAllMatches,
  refreshPlugin,
  /** Calls back when a match was added or changed. */
  onMatches: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  saveMatch: (log: LogMatch) =>
    save(async () => addMatches([await readMatch(log, await getSeen())])),
  getSeen,
  addMatches: (found: ReadMatch[]) => save(() => addMatches(found)),
  /** When the arenas were entered that don't need to be read again. */
  getEntered: async () =>
    new Set(
      (await getMatches())
        .filter((m) => m.readBy === READER_VERSION)
        .map((m) => m.dutyStart),
    ),
  updateMatches: (ids: string[], change: (match: Match) => Partial<Match>) => {
    const wanted = new Set(ids);
    return save(async () => {
      // The plugin can have tags that the logs don't.
      const all = await getAllMatches();
      const shown = new Map(all.map((m) => [m.id, m]));
      await saveMatches(
        (await getMatches()).map((m) =>
          wanted.has(m.id) ? { ...m, ...change(shown.get(m.id) ?? m) } : m,
        ),
      );
    });
  },

  getDetails: readDetails,
  getTimeline: readTimeline,
  getReplay: async (id: string) => (await detailsOf(id)).replay ?? null,
  /** Null if there's no log of the match. */
  getLogStats: async (id: string): Promise<MatchStats | null> => {
    const { log } =
      latest?.id === id ? await latest.details : await readDetails(id);
    return log ? buildStats(log) : null;
  },

  getModel: async (path: string) => (await host.getModel(path)) ?? undefined,

  callSite: host.callSite,
  openLink: (url: string) => void host.openLink(url),

  listLogs: host.listLogs,
  findVisits: host.findVisits,
  readVisit: host.readVisit,
  openLogs: host.openLogs,
  readLogs: host.readLogs,
  /** Keeps what the game says, and calls back for the results screen. */
  watchResults: (onResults: () => void) =>
    on('gameSeen', (seen) => {
      void save(() => keep(seen));
      if ('result' in seen) onResults();
    }),
};
