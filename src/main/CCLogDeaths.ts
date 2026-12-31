/**
 * Reads knockouts from the IINACT log, for the victim's MP and Guard cooldown,
 * and everything the trackers work out.
 * PvpStats doesn't have the MP: its snapshot is taken after death, when it's
 * already 0.
 * Cached on disk per match.
 */
import type { LogLine } from 'parsing/logLine';
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { CCLogDeath, CCLogRequest, CCLogShieldStat, CCLogStats } from './types';
import ShieldTracker from './CCLogShields';
import ActionTracker from './CCLogActions';
import HealTracker from './CCLogHealing';
import UseTracker from './CCLogUses';
import { isSettled, logDir, readLogs } from './IinactLog';
import { oneAtATime } from '../utils/async';
import { isPlayer } from './ccLog';
import { parseJson } from '../utils/trust';

/** Guard (29054) */
const GUARD_ID = '717E';
const GUARD_RECAST_MS = 30_000;
/**
 * The log uses the server's clock and PvpStats the PC's. They can be tens of
 * seconds apart.
 */
const PAD_MS = 60_000;
const CACHE_VERSION = 23;
const LINE_TYPES = new Set('01 03 21 22 24 25 26 30 33 37 38 39'.split(' '));

type Cache = {
  v: number;
  dir: string;
  matches: Record<string, CCLogStats | null>;
};

class DeathTracker {
  deaths: CCLogDeath[] = [];

  private alive = new Map<string, { t: number; mp: number }>();

  private zeroAt = new Map<string, number>();

  private guardAt = new Map<string, number>();

  constructor(private matchStart: number) {}

  private sample(
    [id = '', name]: string[],
    [hp, maxHp, mp]: string[],
    t: number,
  ) {
    if (!isPlayer(id) || !name || !hp || !Number(maxHp)) return;
    if (hp === '0') this.zeroAt.set(name, t);
    else this.alive.set(name, { t, mp: Number(mp) });
  }

  private died(name: string, t: number) {
    const zero = this.zeroAt.get(name);
    const moment = zero !== undefined && t - zero < 6000 ? zero : t;
    const last = this.alive.get(name);
    const guard = moment - (this.guardAt.get(name) ?? -Infinity);
    const death: CCLogDeath = { name, t: moment };
    if (last && last.t <= moment && moment - last.t < 20_000) {
      death.mp = last.mp;
    }
    if (guard >= 0 && guard < GUARD_RECAST_MS) {
      death.guardAgo = Math.round(guard / 100) / 10;
    }
    this.deaths.push(death);
    this.zeroAt.delete(name);
    this.alive.delete(name);
  }

  add(f: LogLine, t: number) {
    switch (f[0]) {
      case '39':
        this.sample(f.slice(2), f.slice(4), t);
        break;
      case '21':
      case '22':
        if (!f[44]) break;
        if (f[4] === GUARD_ID && isPlayer(f[2])) this.guardAt.set(f[3], t);
        this.sample(f.slice(6), f.slice(24), t);
        this.sample(f.slice(2), f.slice(34), t);
        break;
      case '25':
        if (isPlayer(f[2]) && t >= this.matchStart - PAD_MS) {
          this.died(f[3], t);
        }
        break;
      default:
    }
  }
}

const readMatch = async (
  dir: string,
  req: CCLogRequest,
): Promise<CCLogStats | null> => {
  const deaths = new DeathTracker(req.start);
  const shields = new ShieldTracker(req.start);
  const actions = new ActionTracker(req.start);
  const healing = new HealTracker(req.start);
  const uses = new UseTracker(req.start);
  shields.onAbsorbed = (owner, hp, t) => actions.absorbed(owner, hp, t);
  // Actions have to run before the shields, so a hit sees the statuses from
  // when it landed.
  const trackers = [actions, shields, healing, uses, deaths];
  // Extra lead to catch a Guard used just before the first death.
  const from = req.start - PAD_MS - GUARD_RECAST_MS;
  const found = await readLogs(
    dir,
    from,
    req.end + PAD_MS,
    LINE_TYPES,
    (f, t) => trackers.forEach((tracker) => tracker.add(f, t)),
  );
  if (!found) return null;

  const stats = shields.result();
  const merge = <T>(
    by: Record<string, T>,
    convert: (from: T, to: CCLogShieldStat) => Partial<CCLogShieldStat>,
  ) =>
    Object.entries(by).forEach(([name, value]) => {
      const stat = (stats[name] ??= {
        given: 0,
        effective: 0,
        absorbed: 0,
        blocked: 0,
        by: {},
      });
      Object.assign(stat, convert(value, stat));
    });
  merge(actions.mitigated(), (m) => ({
    mitigated: m.total,
    mitigatedBy: m.by,
    mitigatedGuard: m.guard,
    mitigatedGuardNames: m.guardNames,
  }));
  merge(actions.amplified(), (a) => ({
    amplified: a.total,
    amplifiedBy: a.by,
  }));
  merge(healing.healed(), (h) => ({
    healedBy: h.by,
    healedEffectiveBy: h.effectiveBy,
    healingReducedBy: h.reducedBy,
    healedRecuperate: h.recuperate,
    healedRecuperateNames: h.recuperateNames,
  }));
  merge(uses.result(), (used, stat) => {
    const [, absorbed, casts] = stat.by[uses.aegisName] ?? [0, 0, 0];
    return casts
      ? { uses: used, aegisAbsorbed: Math.round(absorbed / casts) }
      : { uses: used };
  });
  return { deaths: deaths.deaths, shields: stats, actions: actions.actions() };
};

let cache: Cache | undefined;
const queue = oneAtATime();

const cachePath = () =>
  path.join(app.getPath('userData'), 'cc-log-deaths.json');

const loadCache = async (dir: string): Promise<Cache> => {
  if (cache?.dir === dir) return cache;
  try {
    const saved = parseJson<Cache>(
      await fs.promises.readFile(cachePath(), 'utf-8'),
    );
    if (saved.v === CACHE_VERSION && saved.dir === dir) return saved;
  } catch {
    /* no cache yet */
  }
  return { v: CACHE_VERSION, dir, matches: {} };
};

/** By match id. Null if no log covers the match. */
export const getLogStats = (
  reqs: CCLogRequest[],
): Promise<Record<string, CCLogStats | null>> =>
  queue(async () => {
    const dir = logDir();
    if (!dir) return {};
    cache = await loadCache(dir);
    const out: Record<string, CCLogStats | null> = {};
    let changed = false;
    for (const req of reqs) {
      try {
        const stats = cache.matches[req.id];
        out[req.id] = stats === undefined ? await readMatch(dir, req) : stats;
        if (stats === undefined && isSettled(req.end)) {
          cache.matches[req.id] = out[req.id] ?? null;
          changed = true;
        }
      } catch (e) {
        console.warn('[CCLogDeaths] Failed to read log for', req.id, e);
      }
    }
    if (changed) {
      await fs.promises
        .writeFile(cachePath(), JSON.stringify(cache))
        .catch((e: unknown) =>
          console.warn('[CCLogDeaths] Failed to save cache:', e),
        );
    }
    return out;
  });
