/**
 * Matches from the PvpStats plugin (https://github.com/wrath16/PvpStats).
 * Its database is LiteDB, which Node can't read, so tools/pvpstats-export
 * turns it into JSON.
 * CC recordings are linked to a match by start time and territory. The match
 * is saved in the metadata, and replaces the result and teams.
 */
import { execFile } from 'child_process';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { app } from 'electron';
import { getSetting } from '../config/settings';
import { VideoCategory } from '../types/VideoCategory';
import { sleep } from '../utils/async';
import { getSortedVideos, readMetadata, writeMetadata } from './files';
import { getAssetPath } from './paths';
import type {
  Metadata,
  PvpStatsMatch,
  PvpStatsTimeline,
  RawCombatant,
} from './types';
import { refreshVideos } from './videos';
import { parseJson } from '../utils/trust';

/** Max difference in start time. */
export const MATCH_WINDOW_MS = 2 * 60 * 1000;

/** PvpStats may not have written the match yet. */
const RETRY_DELAYS_MS = [5_000, 20_000, 60_000, 180_000];

const modified = (file: string) =>
  fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;

/**
 * The official plugin and PvP Tracker Plus each have their own database. Uses
 * the one written to last. Writes go to the log file first.
 */
const databaseDir = () => {
  if (process.platform !== 'win32') return undefined;
  const root = path.join(app.getPath('appData'), 'XIVLauncher/pluginConfigs');
  return ['PvpStats', 'PvpStatsPlus']
    .map((name) => path.join(root, name))
    .filter((dir) => fs.existsSync(path.join(dir, 'data.db')))
    .map((dir) => ({
      dir,
      time: Math.max(
        modified(path.join(dir, 'data.db')),
        modified(path.join(dir, 'data-log.db')),
      ),
    }))
    .sort((a, b) => b.time - a.time)[0]?.dir;
};

const helper = () => getAssetPath('pvpstats-export', 'pvpstats-export.exe');

/** Undefined if it can't be used. */
const availableDir = () =>
  getSetting('linkPvpStats') && fs.existsSync(helper())
    ? databaseDir()
    : undefined;

/** Undefined if it can't be used. `args` gets the database and output file. */
const exportJson = async (
  args: (dir: string, out: string) => string[],
): Promise<string | undefined> => {
  const dir = availableDir();
  if (!dir) return undefined;
  const out = path.join(
    app.getPath('temp'),
    `xivrecorder-${randomUUID()}.json`,
  );
  try {
    await promisify(execFile)(helper(), args(dir, out), {
      timeout: 60_000,
      windowsHide: true,
    });
    return await fs.promises.readFile(out, 'utf-8');
  } catch (error) {
    console.warn('[PvpStats] Export failed', String(error));
    return undefined;
  } finally {
    await fs.promises.rm(out, { force: true });
  }
};

const exportMatches = async (since: number, timelines: boolean) => {
  const json = await exportJson((dir, out) => [
    dir,
    out,
    String(Math.max(0, Math.floor(since))),
    ...(timelines ? ['--include-timelines'] : []),
  ]);
  return json === undefined ? undefined : parseJson<PvpStatsMatch[]>(json);
};

const startOf = (m: PvpStatsMatch) => m.matchStart ?? m.dutyStart ?? 0;

/** For the CC Stats page, without timelines. */
let allMatches: PvpStatsMatch[] | undefined;
const timelines = new Map<string, PvpStatsTimeline>();

const getMatches = async (refresh: boolean): Promise<PvpStatsMatch[]> => {
  if (!availableDir()) return [];
  if (refresh || !allMatches) {
    const matches = await exportMatches(0, false);
    allMatches = matches?.sort((a, b) => startOf(b) - startOf(a)) ?? allMatches;
  }
  return allMatches ?? [];
};

const getTimeline = async (id: string) => {
  const known = timelines.get(id);
  if (known) return known;
  const json = await exportJson((dir, out) => ['--timeline', dir, id, out]);
  const timeline = parseJson<PvpStatsTimeline | null>(json ?? 'null');
  if (timeline) timelines.set(id, timeline);
  return timeline;
};

const startOfVideo = (metadata: Metadata) => metadata.date ?? metadata.start;

/** The closest match in the same arena. */
export const findMatch = (metadata: Metadata, matches: PvpStatsMatch[]) => {
  const start = startOfVideo(metadata);
  if (!start) return undefined;
  const { zoneID } = metadata;
  const distance = (m: PvpStatsMatch) => Math.abs(startOf(m) - start);
  return matches
    .filter((m) => !zoneID || !m.territoryId || m.territoryId === zoneID)
    .filter((m) => distance(m) <= MATCH_WINDOW_MS)
    .sort((a, b) => distance(a) - distance(b))[0];
};

/** The match or its timeline is missing. */
export const needsLink = (metadata: Metadata) => {
  const { category, pvpStats } = metadata;
  if (category !== VideoCategory.CrystallineConflict) return false;
  if (!startOfVideo(metadata)) return false;
  // Null means that PvpStats has no timeline for this match.
  return !pvpStats || (!pvpStats.timeline && pvpStats.timelineId !== null);
};

export const applyMatch = (
  metadata: Metadata,
  match: PvpStatsMatch,
): Metadata => {
  const teamIds = new Map([
    ...(match.teams.Astra?.players ?? []).map((p) => [p.name, 1] as const),
    ...(match.teams.Umbra?.players ?? []).map((p) => [p.name, 2] as const),
  ]);
  const withTeam = (c: RawCombatant) => ({
    ...c,
    _teamId: teamIds.get(c._name ?? '') ?? c._teamId,
  });
  const { localTeam, winner } = match;
  return {
    ...metadata,
    pvpStats: match,
    combatants: metadata.combatants.map(withTeam),
    player: metadata.player && withTeam(metadata.player),
    winner,
    localTeam,
    ...(localTeam &&
      winner !== 'Unknown' && {
        result: winner === localTeam,
        resultSource: 'pvpstats',
      }),
  };
};

/** Uses a single export. Returns how many were linked. */
const link = async (videos: string[]) => {
  const pending: { video: string; metadata: Metadata }[] = [];
  for (const video of videos) {
    const metadata = await readMetadata(video).catch(() => undefined);
    if (metadata && needsLink(metadata)) pending.push({ video, metadata });
  }
  if (pending.length === 0) return 0;
  const starts = pending.map((p) => startOfVideo(p.metadata) ?? Infinity);
  const since = Math.min(...starts) - MATCH_WINDOW_MS;
  const matches = (await exportMatches(since, true)) ?? [];
  let linked = 0;
  for (const { video, metadata } of pending) {
    const match = findMatch(metadata, matches);
    if (!match) continue;
    await writeMetadata(video, applyMatch(metadata, match));
    linked++;
  }
  console.info('[PvpStats] Linked', linked, 'of', pending.length);
  if (linked > 0) {
    allMatches = undefined;
    await refreshVideos();
  }
  return linked;
};

export const linkVideo = async (video: string) => {
  for (const delay of [0, ...RETRY_DELAYS_MS]) {
    await sleep(delay);
    if (!availableDir() || (await link([video])) > 0) return;
  }
  console.warn('[PvpStats] No match found for', path.basename(video));
};

export const linkAllVideos = async () => {
  const dir = getSetting('storagePath');
  if (!dir || !availableDir()) return 0;
  const videos = await getSortedVideos(dir).catch(() => []);
  return link(videos.map((v) => v.name));
};

export const pvpStatsApi = {
  getPvpStatsStatus: () => {
    const dir = databaseDir();
    return {
      enabled: getSetting('linkPvpStats'),
      available: Boolean(availableDir()),
      databasePath: dir && path.join(dir, 'data.db'),
    };
  },
  getMatches,
  getTimeline,
  linkAllVideos,
};
