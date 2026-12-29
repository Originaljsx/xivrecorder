/**
 * Models for the replay, downloaded from the website and kept on disk. The
 * arenas are made from the game's files with tools/arena-export here and
 * scripts/arenas.mjs in ccstats-web.
 */
import fs from 'fs';
import path from 'path';
import { app, net } from 'electron';
import { arenaFiles, replayModels } from './constants';

const SITE = 'https://ccstats.vercel.app';
const TIMEOUT_MS = 2 * 60_000;

export default class ArenaModels {
  private static instance: ArenaModels;

  private running = new Map<string, Promise<Uint8Array | null>>();

  static getInstance() {
    if (!ArenaModels.instance) ArenaModels.instance = new ArenaModels();
    return ArenaModels.instance;
  }

  private static dir() {
    return path.join(app.getPath('userData'), 'cc-arenas');
  }

  /** Arenas that versions up to 0.2.55 built, 45 to 432 MB each. */
  private static async removeOld() {
    const files = await fs.promises.readdir(ArenaModels.dir());
    await Promise.all(
      files
        .filter((f) => /^\d+-v1\.glb/.test(f))
        .map((f) => fs.promises.unlink(path.join(ArenaModels.dir(), f))),
    );
  }

  private static async load(
    folder: 'arenas' | 'models',
    name: string,
  ): Promise<Uint8Array | null> {
    const file = path.join(ArenaModels.dir(), `${name}.glb`);
    const tagFile = `${file}.etag`;
    await fs.promises.mkdir(ArenaModels.dir(), { recursive: true });
    await ArenaModels.removeOld().catch(() => {});
    const saved = await fs.promises.readFile(file).catch(() => null);
    const tag =
      saved && (await fs.promises.readFile(tagFile, 'utf-8').catch(() => ''));
    try {
      const res = await net.fetch(`${SITE}/${folder}/${name}.glb`, {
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
    } catch (e) {
      console.warn('[ArenaModels] Could not download', name, String(e));
      return saved && new Uint8Array(saved);
    }
  }

  /** Null if it was never downloaded and can't be now. */
  public get(zone: number): Promise<Uint8Array | null> {
    const name = arenaFiles[zone];
    return name ? this.once('arenas', name) : Promise.resolve(null);
  }

  /** The crystal or a creature. */
  public getModel(name: string): Promise<Uint8Array | null> {
    return replayModels.includes(name)
      ? this.once('models', name)
      : Promise.resolve(null);
  }

  private once(folder: 'arenas' | 'models', name: string) {
    let p = this.running.get(name);
    if (!p) {
      p = ArenaModels.load(folder, name).finally(() =>
        this.running.delete(name),
      );
      this.running.set(name, p);
    }
    return p;
  }
}
