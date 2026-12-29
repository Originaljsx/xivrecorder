/**
 * Links CC recordings to matches from the PvpStats plugin
 * (https://github.com/wrath16/PvpStats).
 * PvpStats uses LiteDB, which Node can't read, so tools/pvpstats-export dumps
 * it as JSON.
 * Matches are found by start time and territory ID. Linking adds the scoreboard
 * and timeline to the metadata and replaces the result and team IDs with
 * PvpStats' own.
 */
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import ConfigService from '../config/ConfigService';
import DiskClient from '../storage/DiskClient';
import {
  Metadata,
  PvpStatsMatch,
  PvpStatsStatus,
  PvpStatsTimeline,
} from './types';
import {
  getAssetPath,
  getMetadataForVideo,
  getSortedVideos,
  writeMetadataFile,
} from './util';
import { VideoCategory } from '../types/VideoCategory';

/** Max difference in start time. */
export const MATCH_WINDOW_MS = 2 * 60 * 1000;

/** PvpStats may not have written the match yet. */
const RETRY_DELAYS_MS = [5_000, 20_000, 60_000, 180_000];

export default class PvpStatsLink {
  private static instance: PvpStatsLink;

  private inFlight = new Set<string>();

  /** For the CC Stats page, without timelines. */
  private cachedMatches: PvpStatsMatch[] | null = null;

  /** By TimelineId. */
  private cachedTimelines = new Map<string, PvpStatsTimeline | null>();

  public static getInstance() {
    if (!PvpStatsLink.instance) {
      PvpStatsLink.instance = new PvpStatsLink();
    }
    return PvpStatsLink.instance;
  }

  /**
   * The official plugin and PvP Tracker Plus each have their own database. Use
   * the one written to last.
   */
  public databaseDir(): string | undefined {
    const root = path.join(
      app.getPath('appData'),
      'XIVLauncher',
      'pluginConfigs',
    );
    let best: { dir: string; mtime: number } | undefined;

    for (const name of ['PvpStats', 'PvpStatsPlus']) {
      const dir = path.join(root, name);
      let mtime = -1;

      // Writes go to the log file first, so check both.
      for (const file of ['data.db', 'data-log.db']) {
        try {
          mtime = Math.max(mtime, fs.statSync(path.join(dir, file)).mtimeMs);
        } catch {
          // Not there.
        }
      }

      if (!fs.existsSync(path.join(dir, 'data.db'))) continue;
      if (!best || mtime > best.mtime) best = { dir, mtime };
    }

    return best?.dir;
  }

  public helperPath(): string {
    return getAssetPath('pvpstats-export', 'pvpstats-export.exe');
  }

  public getStatus(): PvpStatsStatus {
    const cfg = ConfigService.getInstance();
    const settingEnabled = Boolean(cfg.get<boolean>('linkPvpStats'));
    const dir = process.platform === 'win32' ? this.databaseDir() : undefined;
    const helperExists =
      process.platform === 'win32' && fs.existsSync(this.helperPath());

    return {
      enabled: settingEnabled,
      available: Boolean(settingEnabled && dir && helperExists),
      databasePath: dir ? path.join(dir, 'data.db') : undefined,
    };
  }

  public enabled(): boolean {
    const cfg = ConfigService.getInstance();

    if (!cfg.get<boolean>('linkPvpStats')) {
      console.info('[PvpStatsLink] Disabled in settings');
      return false;
    }

    if (process.platform !== 'win32') {
      console.info('[PvpStatsLink] Not on Windows, skipping');
      return false;
    }

    const dir = this.databaseDir();
    if (!dir) {
      console.info('[PvpStatsLink] PvpStats database not found');
      return false;
    }

    const helper = this.helperPath();
    if (!fs.existsSync(helper)) {
      console.warn('[PvpStatsLink] Helper missing at', helper);
      return false;
    }

    return true;
  }

  private async runHelper<T>(args: string[]): Promise<T> {
    const out = path.join(
      app.getPath('temp'),
      `xivrecorder-pvpstats-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`,
    );

    const finalArgs = args.map((a) => (a === '__OUT__' ? out : a));

    await new Promise<void>((resolve, reject) => {
      execFile(
        this.helperPath(),
        finalArgs,
        { timeout: 60_000, windowsHide: true },
        (error, _stdout, stderr) => {
          if (error) {
            reject(new Error(`${error.message} ${stderr}`.trim()));
          } else {
            resolve();
          }
        },
      );
    });

    try {
      const json = await fs.promises.readFile(out, 'utf-8');
      return JSON.parse(json) as T;
    } finally {
      fs.promises.unlink(out).catch(() => {});
    }
  }

  public async fetchMatches(
    sinceMs: number,
    includeTimelines = true,
  ): Promise<PvpStatsMatch[]> {
    const dir = this.databaseDir();
    if (!dir) return [];

    const args = [dir, '__OUT__', String(Math.max(0, Math.floor(sinceMs)))];
    if (includeTimelines) args.push('--include-timelines');

    return this.runHelper<PvpStatsMatch[]>(args);
  }

  /**
   * For the CC Stats page, without timelines. Cached until `forceRefresh` or a
   * new recording is linked.
   */
  public async fetchAllMatches(forceRefresh = false): Promise<PvpStatsMatch[]> {
    if (!this.enabled()) return [];
    if (!forceRefresh && this.cachedMatches) return this.cachedMatches;

    try {
      const matches = await this.fetchMatches(0, false);
      matches.sort(
        (a, b) =>
          (b.matchStart ?? b.dutyStart ?? 0) -
          (a.matchStart ?? a.dutyStart ?? 0),
      );
      this.cachedMatches = matches;
      return matches;
    } catch (e) {
      console.warn('[PvpStatsLink] Failed to load match history:', String(e));
      return this.cachedMatches ?? [];
    }
  }

  public async fetchTimeline(
    timelineId: string,
  ): Promise<PvpStatsTimeline | null> {
    if (!timelineId || !this.enabled()) return null;
    if (this.cachedTimelines.has(timelineId)) {
      return this.cachedTimelines.get(timelineId) ?? null;
    }

    const dir = this.databaseDir();
    if (!dir) return null;

    try {
      const timeline = await this.runHelper<PvpStatsTimeline | null>([
        '--timeline',
        dir,
        timelineId,
        '__OUT__',
      ]);
      this.cachedTimelines.set(timelineId, timeline);
      return timeline;
    } catch (e) {
      console.warn(
        '[PvpStatsLink] Failed to load timeline',
        timelineId,
        String(e),
      );
      return null;
    }
  }

  public clearCache(): void {
    this.cachedMatches = null;
  }

  public static correlate(
    metadata: Metadata,
    matches: PvpStatsMatch[],
  ): PvpStatsMatch | undefined {
    const start = metadata.date ?? metadata.start;
    if (!start) return undefined;

    let best: PvpStatsMatch | undefined;
    let bestDelta = Number.POSITIVE_INFINITY;

    for (const m of matches) {
      const mStart = m.matchStart ?? m.dutyStart;
      if (!mStart) continue;

      if (
        metadata.zoneID &&
        m.territoryId &&
        m.territoryId !== metadata.zoneID
      ) {
        continue;
      }

      const delta = Math.abs(mStart - start);
      if (delta <= MATCH_WINDOW_MS && delta < bestDelta) {
        best = m;
        bestDelta = delta;
      }
    }

    return best;
  }

  /** True if the PvpStats data or its timeline is missing. */
  public static needsLinkOrUpgrade(metadata: Metadata): boolean {
    if (metadata.category !== VideoCategory.CrystallineConflict) return false;
    if (!(metadata.date ?? metadata.start)) return false;
    if (!metadata.pvpStats) return true;
    // Null means PvpStats has no timeline for this match.
    if (!metadata.pvpStats.timeline && metadata.pvpStats.timelineId !== null) {
      return true;
    }
    return false;
  }

  /** Returns a new object. */
  public static apply(metadata: Metadata, match: PvpStatsMatch): Metadata {
    const teamIdFor = new Map<string, number>();
    for (const [teamName, team] of Object.entries(match.teams)) {
      const id = teamName === 'Astra' ? 1 : 2;
      for (const p of team?.players ?? []) teamIdFor.set(p.name, id);
    }

    const relabel = (c: Metadata['combatants'][number]) => {
      const id = c._name ? teamIdFor.get(c._name) : undefined;
      return id ? { ...c, _teamId: id } : c;
    };

    const updated: Metadata = {
      ...metadata,
      pvpStats: match,
      combatants: metadata.combatants.map(relabel),
      player: metadata.player ? relabel(metadata.player) : metadata.player,
      winner: match.winner,
      localTeam: match.localTeam,
    };

    if (
      match.localTeam &&
      (match.winner === 'Astra' || match.winner === 'Umbra')
    ) {
      updated.result = match.winner === match.localTeam;
      updated.resultSource = 'pvpstats';
    }

    return updated;
  }

  public async linkVideo(videoPath: string, attempt = 0): Promise<boolean> {
    if (!this.enabled()) return false;
    if (attempt === 0 && this.inFlight.has(videoPath)) return false;
    this.inFlight.add(videoPath);

    let scheduledRetry = false;

    try {
      const metadata = await getMetadataForVideo(videoPath);
      if (!PvpStatsLink.needsLinkOrUpgrade(metadata)) return true;

      const start = metadata.date ?? metadata.start;
      if (!start) return false;

      const matches = await this.fetchMatches(start - MATCH_WINDOW_MS, true);
      const match = PvpStatsLink.correlate(metadata, matches);

      if (match) {
        await writeMetadataFile(videoPath, PvpStatsLink.apply(metadata, match));
        this.clearCache();
        console.info(
          '[PvpStatsLink] Linked',
          path.basename(videoPath),
          `-> ${match.arena} ${match.winner} wins, local team ${match.localTeam}`,
          match.timeline
            ? `(${match.timeline.limitBreaks.length} LBs)`
            : '(no timeline)',
        );
        await DiskClient.getInstance().refreshVideos();
        return true;
      }

      if (attempt < RETRY_DELAYS_MS.length) {
        const delay = RETRY_DELAYS_MS[attempt];
        console.info(
          '[PvpStatsLink] No PvpStats match yet for',
          path.basename(videoPath),
          `retrying in ${delay / 1000}s`,
        );
        scheduledRetry = true;
        setTimeout(() => {
          this.linkVideo(videoPath, attempt + 1).catch((e) =>
            console.warn('[PvpStatsLink] Retry failed:', String(e)),
          );
        }, delay);
        return false;
      }

      console.warn('[PvpStatsLink] Gave up linking', path.basename(videoPath));
      return false;
    } catch (e) {
      console.warn('[PvpStatsLink] Link failed:', String(e));
      return false;
    } finally {
      if (!scheduledRetry) this.inFlight.delete(videoPath);
    }
  }

  /** Uses a single helper run for all of them. */
  public async linkAllUnlinked(): Promise<number> {
    console.info(
      '[PvpStatsLink] Checking for CC recordings to backfill/upgrade',
    );
    if (!this.enabled()) return 0;

    const storageDir = ConfigService.getInstance().get<string>('storagePath');
    if (!storageDir) return 0;

    const pending: { videoPath: string; metadata: Metadata }[] = [];

    try {
      const videos = await getSortedVideos(storageDir);

      for (const video of videos) {
        try {
          const metadata = await getMetadataForVideo(video.name);
          if (!PvpStatsLink.needsLinkOrUpgrade(metadata)) continue;
          pending.push({ videoPath: video.name, metadata });
        } catch {
          // Missing or unreadable metadata.
        }
      }

      if (pending.length === 0) return 0;

      const oldest = Math.min(
        ...pending.map((p) => (p.metadata.date ?? p.metadata.start) as number),
      );

      const matches = await this.fetchMatches(oldest - MATCH_WINDOW_MS, true);
      let linked = 0;

      for (const { videoPath, metadata } of pending) {
        const match = PvpStatsLink.correlate(metadata, matches);
        if (!match) continue;
        await writeMetadataFile(videoPath, PvpStatsLink.apply(metadata, match));
        linked++;
      }

      console.info(
        '[PvpStatsLink] Backfill linked/upgraded',
        linked,
        'of',
        pending.length,
        'CC recordings',
      );

      if (linked > 0) {
        this.clearCache();
        await DiskClient.getInstance().refreshVideos();
      }
      return linked;
    } catch (e) {
      console.warn('[PvpStatsLink] Backfill failed:', String(e));
      return 0;
    }
  }
}
