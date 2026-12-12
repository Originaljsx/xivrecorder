/**
 * Real arena scenery for the 3D match replay.
 *
 * The bundled helper (tools/arena-export) reads a zone's terrain and placed
 * models out of the player's own FFXIV install and writes them as one binary
 * glTF. That is slow the first time (tens of seconds), so the result is kept
 * in the app's data folder per zone. Nothing from the game is shipped with
 * the app.
 */
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { getAssetPath } from './util';

/** Bump when the helper's output changes, to rebuild cached arenas. */
const FORMAT = 1;
const TIMEOUT_MS = 10 * 60_000;

export default class ArenaModels {
  private static instance: ArenaModels;

  private running = new Map<number, Promise<Uint8Array | null>>();

  static getInstance() {
    if (!ArenaModels.instance) ArenaModels.instance = new ArenaModels();
    return ArenaModels.instance;
  }

  private static helperPath() {
    return getAssetPath('arena-export', 'arena-export.exe');
  }

  private static cacheFile(zone: number) {
    return path.join(
      app.getPath('userData'),
      'cc-arenas',
      `${zone}-v${FORMAT}.glb`,
    );
  }

  /** The game's sqpack folder, from XIVLauncher's settings or the usual spots. */
  private static sqpackDir(): string | undefined {
    const candidates: string[] = [];
    try {
      const cfg = JSON.parse(
        fs.readFileSync(
          path.join(
            app.getPath('appData'),
            'XIVLauncher',
            'launcherConfigV3.json',
          ),
          'utf-8',
        ),
      );
      if (typeof cfg.GamePath === 'string') candidates.push(cfg.GamePath);
    } catch {
      /* XIVLauncher not installed */
    }
    const pf86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
    candidates.push(
      path.join(pf86, 'SquareEnix', 'FINAL FANTASY XIV - A Realm Reborn'),
      path.join(
        pf86,
        'Steam',
        'steamapps',
        'common',
        'FINAL FANTASY XIV Online',
      ),
      path.join(
        pf86,
        'Steam',
        'steamapps',
        'common',
        'FINAL FANTASY XIV - A Realm Reborn',
      ),
    );
    return candidates
      .map((c) => path.join(c, 'game', 'sqpack'))
      .find((dir) => fs.existsSync(path.join(dir, 'ffxiv')));
  }

  private static async build(zone: number): Promise<Uint8Array | null> {
    const file = ArenaModels.cacheFile(zone);
    try {
      return new Uint8Array(await fs.promises.readFile(file));
    } catch {
      /* not built yet */
    }
    if (process.platform !== 'win32') return null;
    const helper = ArenaModels.helperPath();
    const sqpack = ArenaModels.sqpackDir();
    if (!fs.existsSync(helper) || !sqpack) {
      console.info('[ArenaModels] No helper or game install; using the plan');
      return null;
    }

    const started = Date.now();
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    try {
      const stdout = await new Promise<string>((resolve, reject) => {
        execFile(
          helper,
          [sqpack, String(zone), tmp],
          { timeout: TIMEOUT_MS, windowsHide: true },
          (error, out, stderr) => {
            if (error) reject(new Error(`${error.message} ${stderr}`.trim()));
            else resolve(out);
          },
        );
      });
      await fs.promises.rename(tmp, file);
      console.info(
        `[ArenaModels] Built zone ${zone} in ${Date.now() - started} ms:`,
        stdout.trim(),
      );
      return new Uint8Array(await fs.promises.readFile(file));
    } catch (e) {
      console.warn('[ArenaModels] Failed to build zone', zone, String(e));
      fs.promises.unlink(tmp).catch(() => {});
      return null;
    }
  }

  /** The zone's scenery as a .glb, or null if it cannot be built here. */
  public get(zone: number): Promise<Uint8Array | null> {
    if (!Number.isInteger(zone) || zone <= 0) return Promise.resolve(null);
    let p = this.running.get(zone);
    if (!p) {
      p = ArenaModels.build(zone).finally(() => this.running.delete(zone));
      this.running.set(zone, p);
    }
    return p;
  }
}
