/**
 * Reads Crystalline Conflict knockouts out of the IINACT network log, for the
 * two things PvpStats can't tell us: how much MP a player had when they went
 * down (its victim snapshot is taken after death, when MP is already 0) and
 * whether their Guard was off cooldown (it only stores per-match totals for
 * non-LB actions).
 *
 * Logs are large (~0.5 MB/min), so each file is binary searched by timestamp
 * and only the match's own window is read. Results are cached on disk per
 * PvpStats match id, since a finished match's log never changes.
 */
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import ConfigService from '../config/ConfigService';
import { CCLogActions, CCLogDeath, CCLogShieldStat } from './types';
import ShieldTracker from './CCLogShields';
import ActionTracker from './CCLogActions';
import HealTracker from './CCLogHealing';
import { LogFile, listLogFiles, scanLog } from './IinactLog';

export type CCLogRequest = { id: string; start: number; end: number };

/** PvP Guard (action 29054). */
const GUARD_ID = '717E';
const GUARD_RECAST_S = 30;
/**
 * IINACT stamps lines with the game server's clock while PvpStats uses the
 * PC's, and the two can be tens of seconds apart, so read generously around
 * the match. The renderer lines knockouts up by name and time offset.
 */
const PAD_MS = 60_000;
/** Matches this fresh may still be getting flushed to the log. */
const SETTLE_MS = 2 * 60_000;
const CACHE_VERSION = 16;
const DEATH_TYPES = new Set(['21', '22', '25', '39']);
const LINE_TYPES = new Set([
  ...DEATH_TYPES,
  '01',
  '03',
  '24',
  '26',
  '30',
  '33',
  '37',
  '38',
]);

/** What one match's log pass yields. */
type Entry = {
  deaths: CCLogDeath[];
  shields: Record<string, CCLogShieldStat>;
  actions: CCLogActions;
};

type CacheShape = {
  v: number;
  dir: string;
  matches: Record<string, Entry | null>;
};

const isPlayerId = (id: string) => id.startsWith('10');

export default class CCLogDeaths {
  private static instance: CCLogDeaths;

  private cache: CacheShape | null = null;

  private queue: Promise<unknown> = Promise.resolve();

  static getInstance() {
    if (!CCLogDeaths.instance) CCLogDeaths.instance = new CCLogDeaths();
    return CCLogDeaths.instance;
  }

  private cachePath() {
    return path.join(app.getPath('userData'), 'cc-log-deaths.json');
  }

  private logDir(): string | undefined {
    const dir = ConfigService.getInstance().get<string>('iinactLogPath');
    return dir && fs.existsSync(dir) ? dir : undefined;
  }

  private async loadCache(dir: string): Promise<CacheShape> {
    if (this.cache && this.cache.dir === dir) return this.cache;
    try {
      const raw = JSON.parse(
        await fs.promises.readFile(this.cachePath(), 'utf-8'),
      ) as CacheShape;
      if (raw.v === CACHE_VERSION && raw.dir === dir) {
        this.cache = raw;
        return raw;
      }
    } catch {
      /* no cache yet */
    }
    this.cache = { v: CACHE_VERSION, dir, matches: {} };
    return this.cache;
  }

  private async saveCache() {
    if (!this.cache) return;
    try {
      await fs.promises.writeFile(this.cachePath(), JSON.stringify(this.cache));
    } catch (e) {
      console.warn('[CCLogDeaths] Failed to save cache:', String(e));
    }
  }

  private async readMatch(
    files: LogFile[],
    req: CCLogRequest,
  ): Promise<Entry | null> {
    // Extra lead so a Guard used just before the first death still counts.
    const from = req.start - PAD_MS - GUARD_RECAST_S * 1000;
    const to = req.end + PAD_MS;
    const covering = files.filter((f) => f.start <= to && f.end >= from);
    if (covering.length === 0) return null;

    const alive = new Map<string, { t: number; mp: number }>();
    const zeroAt = new Map<string, number>();
    const guardAt = new Map<string, number>();
    const deaths: CCLogDeath[] = [];
    const shields = new ShieldTracker(req.start);
    const actions = new ActionTracker(req.start);
    const healing = new HealTracker(req.start);
    shields.onAbsorbed = (owner, hp, t) => actions.absorbed(owner, hp, t);

    const sample = (
      id: string,
      name: string,
      hp: string,
      maxHp: string,
      mp: string,
      t: number,
    ) => {
      if (
        !isPlayerId(id) ||
        !name ||
        hp === '' ||
        maxHp === '' ||
        maxHp === '0'
      )
        return;
      if (hp === '0') zeroAt.set(name, t);
      else alive.set(name, { t, mp: Number(mp) });
    };

    for (const lf of covering) {
      // eslint-disable-next-line no-await-in-loop
      await scanLog(lf.file, from, to, LINE_TYPES, (f, t) => {
        // Before the shields, so a hit's statuses are read as they were when
        // it landed rather than after its results came in.
        actions.add(f, t);
        shields.add(f, t);
        healing.add(f, t);
        if (!DEATH_TYPES.has(f[0])) return;
        switch (f[0]) {
          case '39':
            sample(f[2], f[3], f[4], f[5], f[6], t);
            break;
          case '21':
          case '22':
            if (f.length < 38) break;
            if (f[4] === GUARD_ID && isPlayerId(f[2])) guardAt.set(f[3], t);
            sample(f[6], f[7], f[24], f[25], f[26], t);
            sample(f[2], f[3], f[34], f[35], f[36], t);
            break;
          case '25': {
            const name = f[3];
            if (!isPlayerId(f[2]) || t < req.start - PAD_MS) break;
            const z = zeroAt.get(name);
            const moment = z !== undefined && t - z < 6000 ? z : t;
            const d: CCLogDeath = { name, t: moment };
            const a = alive.get(name);
            if (
              a &&
              a.t <= moment &&
              moment - a.t < 20_000 &&
              Number.isFinite(a.mp)
            ) {
              d.mp = a.mp;
            }
            const g = guardAt.get(name);
            if (g !== undefined && g <= moment) {
              const ago = (moment - g) / 1000;
              if (ago < GUARD_RECAST_S) d.guardAgo = Math.round(ago * 10) / 10;
            }
            deaths.push(d);
            zeroAt.delete(name);
            alive.delete(name);
            break;
          }
          default:
        }
      });
    }
    const shieldStats = shields.result();
    Object.entries(actions.mitigated()).forEach(([name, m]) => {
      const stat = shieldStats[name] ?? {
        given: 0,
        effective: 0,
        absorbed: 0,
        blocked: 0,
        by: {},
      };
      stat.mitigated = m.total;
      stat.mitigatedBy = m.by;
      stat.mitigatedGuard = m.guard;
      stat.mitigatedGuardNames = m.guardNames;
      shieldStats[name] = stat;
    });
    Object.entries(actions.amplified()).forEach(([name, a]) => {
      const stat = shieldStats[name] ?? {
        given: 0,
        effective: 0,
        absorbed: 0,
        blocked: 0,
        by: {},
      };
      stat.amplified = a.total;
      stat.amplifiedBy = a.by;
      shieldStats[name] = stat;
    });
    Object.entries(healing.healed()).forEach(([name, h]) => {
      const stat = shieldStats[name] ?? {
        given: 0,
        effective: 0,
        absorbed: 0,
        blocked: 0,
        by: {},
      };
      stat.healedBy = h.by;
      stat.healedEffectiveBy = h.effectiveBy;
      stat.healingReducedBy = h.reducedBy;
      stat.healedRecuperate = h.recuperate;
      stat.healedRecuperateNames = h.recuperateNames;
      shieldStats[name] = stat;
    });
    return { deaths, shields: shieldStats, actions: actions.actions() };
  }

  /**
   * The log pass for each requested match, or null where no log covers the
   * match. Calls are serialised so the cache stays coherent.
   */
  private load(reqs: CCLogRequest[]): Promise<Record<string, Entry | null>> {
    const run = async () => {
      const result: Record<string, Entry | null> = {};
      const dir = this.logDir();
      if (!dir) return result;
      const cache = await this.loadCache(dir);
      const todo = reqs.filter((r) => !(r.id in cache.matches));
      reqs.forEach((r) => {
        if (r.id in cache.matches) result[r.id] = cache.matches[r.id];
      });
      if (todo.length === 0) return result;

      const files = await listLogFiles(dir);
      const started = Date.now();
      let dirty = false;
      for (const r of todo) {
        let entry: Entry | null = null;
        try {
          // eslint-disable-next-line no-await-in-loop
          entry = await this.readMatch(files, r);
        } catch (e) {
          console.warn('[CCLogDeaths] Failed to read log for', r.id, String(e));
          continue;
        }
        result[r.id] = entry;
        if (Date.now() - r.end > SETTLE_MS) {
          cache.matches[r.id] = entry;
          dirty = true;
        }
      }
      if (dirty) await this.saveCache();
      console.info(
        `[CCLogDeaths] Read ${todo.length} match(es) from IINACT logs in ${Date.now() - started} ms`,
      );
      return result;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  private static pick<T>(
    all: Record<string, Entry | null>,
    of: (e: Entry) => T,
  ): Record<string, T | null> {
    const out: Record<string, T | null> = {};
    Object.entries(all).forEach(([id, e]) => {
      out[id] = e ? of(e) : null;
    });
    return out;
  }

  /** Knockouts per match id (null = no IINACT log covers the match). */
  public async get(
    reqs: CCLogRequest[],
  ): Promise<Record<string, CCLogDeath[] | null>> {
    return CCLogDeaths.pick(await this.load(reqs), (e) => e.deaths);
  }

  /** Defensive cooldowns and crowd control per match id, for the timeline. */
  public async getActions(
    reqs: CCLogRequest[],
  ): Promise<Record<string, CCLogActions | null>> {
    return CCLogDeaths.pick(await this.load(reqs), (e) => e.actions);
  }

  /** Shield totals per match id, by character name. */
  public async getShields(
    reqs: CCLogRequest[],
  ): Promise<Record<string, Record<string, CCLogShieldStat> | null>> {
    return CCLogDeaths.pick(await this.load(reqs), (e) => e.shields);
  }
}
