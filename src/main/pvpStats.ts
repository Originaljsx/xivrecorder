/**
 * Matches from the PvpStats plugin (https://github.com/wrath16/PvpStats).
 * Its database is LiteDB, which Node can't read, so tools/pvpstats-export
 * turns it into JSON. ccstats/data/plugin.ts puts them together with the ones
 * from the logs.
 */
import { execFile } from 'child_process';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { app } from 'electron';
import { getSetting } from '../config/settings';
import { getAssetPath } from './paths';
import type { PvpStatsMatch, PvpStatsTimeline } from './types';
import { parseJson } from '../utils/trust';

const modified = (file: string) =>
  fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;

/**
 * The official plugin and PvP Tracker Plus each have their own database. Uses
 * the one written to last. Writes go to the log file first.
 */
const findDatabase = () => {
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
    .sort((a, b) => b.time - a.time)[0];
};

const helper = () => getAssetPath('pvpstats-export', 'pvpstats-export.exe');

/** Undefined if it can't be used. */
const availableDatabase = () =>
  getSetting('linkPvpStats') && fs.existsSync(helper())
    ? findDatabase()
    : undefined;

/** Undefined if it fails. `args` gets the output file. */
const exportJson = async (args: (out: string) => string[]) => {
  const out = path.join(
    app.getPath('temp'),
    `xivrecorder-${randomUUID()}.json`,
  );
  try {
    await promisify(execFile)(helper(), args(out), {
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

/** Without timelines. */
let exported: { version: string; matches: PvpStatsMatch[] } | undefined;

export const pvpStatsApi = {
  /** Undefined if nothing changed since the version `known`. */
  getPluginMatches: async (known: string) => {
    const database = availableDatabase();
    const version = database ? `${database.dir} ${database.time}` : '';
    if (version === known) return undefined;
    if (!database) return { version, matches: [] };
    if (exported?.version !== version) {
      const json = await exportJson((out) => [database.dir, out, '0']);
      if (json === undefined) return undefined;
      exported = { version, matches: parseJson(json) };
    }
    return exported;
  },
  getPluginTimeline: async (id: string) => {
    const database = availableDatabase();
    if (!database) return null;
    const json = await exportJson((out) => [
      '--timeline',
      database.dir,
      id,
      out,
    ]);
    return parseJson<PvpStatsTimeline | null>(json ?? 'null');
  },
};
