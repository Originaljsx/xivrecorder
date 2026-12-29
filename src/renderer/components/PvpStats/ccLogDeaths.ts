/**
 * MP and Guard cooldown on knockouts, from the IINACT log. See
 * src/main/CCLogDeaths.ts.
 */
import { useEffect, useState } from 'react';
import { CCLogDeath, PvpStatsKill, PvpStatsMatch } from 'main/types';

/** Cost of Recuperate. */
export const RECUPERATE_MP = 2500;
export const GUARD_RECAST_S = 30;
export const GUARD_ACTION_ID = 29054;

export type LogDeathMap = Record<string, CCLogDeath[] | null>;

const request = (m: PvpStatsMatch) =>
  m.matchStart && m.matchEnd
    ? { id: m.id, start: m.matchStart, end: m.matchEnd }
    : null;

/**
 * By match id, null if no log covers it. Undefined while loading, which can be
 * slow the first time.
 */
export const useLogDeaths = (
  matches: PvpStatsMatch[],
  enabled = true,
): LogDeathMap | undefined => {
  const [data, setData] = useState<LogDeathMap | undefined>();
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    const reqs = matches
      .map(request)
      .filter((r): r is NonNullable<typeof r> => r !== null);
    if (reqs.length === 0) {
      setData({});
      return undefined;
    }
    window.electron.ipcRenderer
      .getPvpStatsLogDeaths(reqs)
      .then((r) => live && setData(r))
      .catch(() => live && setData({}));
    return () => {
      live = false;
    };
  }, [matches, enabled]);
  return data;
};

/**
 * How far the log's clock (server) is ahead of PvpStats' (PC) in ms, by
 * comparing knockouts. Undefined if there are none to compare.
 */
export const logClockOffset = (
  kills: PvpStatsKill[],
  log: CCLogDeath[],
): number | undefined => {
  const votes = new Map<number, number>();
  kills.forEach((k) =>
    log.forEach((d) => {
      const delta = d.t - k.timestamp;
      if (d.name === k.victim && Math.abs(delta) < 90_000) {
        const s = Math.round(delta / 1000);
        votes.set(s, (votes.get(s) ?? 0) + 1);
      }
    }),
  );
  if (votes.size === 0) return undefined;
  const score = (s: number) =>
    (votes.get(s - 1) ?? 0) + (votes.get(s) ?? 0) + (votes.get(s + 1) ?? 0);
  return (
    [...votes.keys()].reduce((a, b) => (score(b) > score(a) ? b : a)) * 1000
  );
};

/**
 * Match PvpStats knockouts to the nearest one in the log, after correcting for
 * the clock offset.
 */
export const alignLogDeaths = (
  kills: PvpStatsKill[],
  log: CCLogDeath[],
): Map<PvpStatsKill, CCLogDeath> => {
  const out = new Map<PvpStatsKill, CCLogDeath>();
  if (kills.length === 0 || log.length === 0) return out;
  const offset = logClockOffset(kills, log);
  if (offset === undefined) return out;

  const used = new Set<CCLogDeath>();
  kills.forEach((k) => {
    let best: CCLogDeath | undefined;
    let bestDist = 4000;
    log.forEach((d) => {
      if (d.name !== k.victim || used.has(d)) return;
      const dist = Math.abs(d.t - offset - k.timestamp);
      if (dist < bestDist) {
        best = d;
        bestDist = dist;
      }
    });
    if (best) {
      used.add(best);
      out.set(k, best);
    }
  });
  return out;
};

export const guardReady = (d: CCLogDeath) => d.guardAgo === undefined;

/** In seconds, 0 if ready. */
export const guardLeft = (d: CCLogDeath) =>
  d.guardAgo === undefined ? 0 : Math.max(0, GUARD_RECAST_S - d.guardAgo);

// Aggregates

export type DeathAgg = {
  deaths: number;
  /** Deaths with an MP reading. */
  mpDeaths: number;
  mpTotal: number;
  /** Deaths with enough MP left for Recuperate. */
  recuperate: number;
  guardReady: number;
};

export const newDeathAgg = (): DeathAgg => ({
  deaths: 0,
  mpDeaths: 0,
  mpTotal: 0,
  recuperate: 0,
  guardReady: 0,
});

export const addDeath = (a: DeathAgg, d: CCLogDeath) => {
  a.deaths += 1;
  if (d.mp !== undefined) {
    a.mpDeaths += 1;
    a.mpTotal += d.mp;
    if (d.mp >= RECUPERATE_MP) a.recuperate += 1;
  }
  if (guardReady(d)) a.guardReady += 1;
};

export const avgMp = (a: DeathAgg) =>
  a.mpDeaths ? a.mpTotal / a.mpDeaths : NaN;
export const recuperateRate = (a: DeathAgg) =>
  a.mpDeaths ? a.recuperate / a.mpDeaths : NaN;
export const guardReadyRate = (a: DeathAgg) =>
  a.deaths ? a.guardReady / a.deaths : NaN;

export const deathsOf = (
  logs: LogDeathMap | undefined,
  matchId: string,
  name: string,
): CCLogDeath[] | undefined => {
  const list = logs?.[matchId];
  return list ? list.filter((d) => d.name === name) : undefined;
};
