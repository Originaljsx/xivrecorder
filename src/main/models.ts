/**
 * Models for the replay, downloaded from the website and kept on disk. The
 * arenas are made from the game's files with tools/arena-export here and
 * scripts/arenas.mjs in ccstats-web.
 */
import fs from 'fs';
import path from 'path';
import { app, net } from 'electron';
import { arenas, replayModels } from './constants';

const SITE = 'https://ccstats.vercel.app';
const TIMEOUT_MS = 2 * 60_000;

const modelDir = () => path.join(app.getPath('userData'), 'cc-arenas');

/** Arenas that versions up to 0.2.55 built, 45 to 432 MB each. */
const removeOld = async () => {
  for (const file of await fs.promises.readdir(modelDir())) {
    if (/^\d+-v1\.glb/.test(file)) {
      await fs.promises.rm(path.join(modelDir(), file), { force: true });
    }
  }
};

const download = async (url: string, file: string) => {
  const tagFile = `${file}.etag`;
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await removeOld().catch(() => {});
  const saved = await fs.promises.readFile(file).catch(() => null);
  const tag =
    saved && (await fs.promises.readFile(tagFile, 'utf-8').catch(() => ''));
  try {
    const res = await net.fetch(url, {
      headers: tag ? { 'If-None-Match': tag } : {},
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 304 && saved) return new Uint8Array(saved);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (Buffer.from(bytes.subarray(0, 4)).toString() !== 'glTF') {
      throw new Error('Not a model');
    }
    // Without the tag it's downloaded again, so a half-saved pair is fine.
    await fs.promises.rm(tagFile, { force: true });
    await fs.promises.writeFile(`${file}.tmp`, bytes);
    await fs.promises.rename(`${file}.tmp`, file);
    await fs.promises.writeFile(tagFile, res.headers.get('etag') ?? '');
    return bytes;
  } catch (error) {
    console.warn('[Models] Could not download', url, String(error));
    return saved && new Uint8Array(saved);
  }
};

const running = new Map<string, Promise<Uint8Array | null>>();

const load = (folder: 'arenas' | 'models', name: string) => {
  const known = running.get(name);
  if (known) return known;
  const loading = download(
    `${SITE}/${folder}/${name}.glb`,
    path.join(modelDir(), `${name}.glb`),
  ).finally(() => running.delete(name));
  running.set(name, loading);
  return loading;
};

/** Null if it was never downloaded and can't be now. */
export const getArenaModel = async (zone: number) => {
  const arena = arenas[zone];
  return arena ? load('arenas', arena.model) : null;
};

/** The crystal, a creature or an animation. */
export const getReplayModel = async (name: string) =>
  replayModels.includes(name) ? load('models', name) : null;
