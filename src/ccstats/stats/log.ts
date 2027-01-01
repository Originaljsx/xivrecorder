/** Stats only the log has. */
import {
  KeyActionKind,
  type PlayerDeath,
  type PlayerLogStat,
  type MatchStats,
  type Kill,
  type Match,
  type MatchTimeline,
} from '../types';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { trust } from '../trust';

/** By match id, null if no log covers it. */
export type LogStats = Partial<Record<string, MatchStats | null>>;

/** Undefined while loading, which is slow the first time. */
export const useLogStats = (matches: Match[], enabled = true) => {
  const [stats, setStats] = useState<LogStats>();
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    const load = async () => {
      const all: LogStats = {};
      for (const { id } of matches) {
        if (!live) return;
        all[id] = await api.getLogStats(id).catch(() => null);
      }
      if (live) setStats(all);
    };
    void load();
    return () => {
      live = false;
    };
  }, [matches, enabled]);
  return stats;
};

/** Undefined while loading, or if there's none. */
export const useTimeline = (match: Match | undefined) => {
  const [timeline, setTimeline] = useState<MatchTimeline>();
  const { id, plugin } = match ?? {};
  useEffect(() => {
    let live = true;
    setTimeline(undefined);
    if (match) {
      void api.getTimeline(match).then((loaded) => live && setTimeline(loaded));
    }
    return () => {
      live = false;
    };
  }, [id, plugin?.timelineId]);
  return timeline;
};

type LogTotals = {
  given: number;
  effective: number;
  absorbed: number;
  blocked: number;
  mitigated: number;
  hpEffective: number;
  healingReduced: number;
  /** Not counted in HP Restored. */
  hpExcluded: number;
};

export const NO_TOTALS: LogTotals = {
  given: 0,
  effective: 0,
  absorbed: 0,
  blocked: 0,
  mitigated: 0,
  hpEffective: 0,
  healingReduced: 0,
  hpExcluded: 0,
};

export const addTotals = (a: LogTotals, b: LogTotals): LogTotals => ({
  given: a.given + b.given,
  effective: a.effective + b.effective,
  absorbed: a.absorbed + b.absorbed,
  blocked: a.blocked + b.blocked,
  mitigated: a.mitigated + b.mitigated,
  hpEffective: a.hpEffective + b.hpEffective,
  healingReduced: a.healingReduced + b.healingReduced,
  hpExcluded: a.hpExcluded + b.hpExcluded,
});

const sum = (values: Record<string, number>) =>
  Object.values(values).reduce((a, b) => a + b, 0);

const without = (
  values: Record<string, number> = {},
  names: string[] = [],
): Record<string, number> =>
  Object.fromEntries(
    Object.entries(values).filter(([name]) => !names.includes(name)),
  );

export type LogOptions = { guard: boolean; recuperate: boolean };

/** Takes off what the options leave out. */
export const applyOptions = (
  stat: PlayerLogStat,
  { guard, recuperate }: LogOptions,
) => {
  const guardNames = guard ? [] : stat.mitigatedGuardNames;
  const recuperateNames = recuperate ? [] : stat.healedRecuperateNames;
  const healedEffectiveBy = without(stat.healedEffectiveBy, recuperateNames);
  const healingReducedBy = stat.healingReducedBy ?? {};
  const mitigatedGuard = guard ? 0 : (stat.mitigatedGuard ?? 0);
  return {
    totals: {
      given: stat.given,
      effective: stat.effective,
      absorbed: stat.absorbed,
      blocked: stat.blocked,
      mitigated: Math.max(0, (stat.mitigated ?? 0) - mitigatedGuard),
      hpEffective: sum(healedEffectiveBy),
      healingReduced: sum(healingReducedBy),
      hpExcluded: recuperate ? 0 : (stat.healedRecuperate ?? 0),
    } satisfies LogTotals,
    shieldsBy: stat.by,
    mitigatedBy: without(stat.mitigatedBy, guardNames),
    healedBy: without(stat.healedBy, recuperateNames),
    healedEffectiveBy,
    healingReducedBy,
    /** HP Restored that the log can explain. */
    healedKnown: sum(stat.healedBy ?? {}),
    amplified: stat.amplified ?? 0,
    amplifiedBy: stat.amplifiedBy ?? {},
  };
};

export type PlayerLog = ReturnType<typeof applyOptions>;

export const NO_SHIELDS: PlayerLogStat = {
  given: 0,
  effective: 0,
  absorbed: 0,
  blocked: 0,
  by: {},
};

/** What Recuperate and Purify cost. */
export const RECUPERATE_MP = 2000;
const GUARD_RECAST_S = 30;

/**
 * How far the log's clock (server) is ahead of the PC's in ms, from the
 * knockouts. Undefined if there are none to compare.
 */
const logClockOffset = (kills: Kill[], log: PlayerDeath[]) => {
  const votes = new Map<number, number>();
  for (const kill of kills) {
    for (const death of log) {
      const delta = death.t - kill.timestamp;
      if (death.name !== kill.victim || Math.abs(delta) >= 90_000) continue;
      const second = Math.round(delta / 1000);
      votes.set(second, (votes.get(second) ?? 0) + 1);
    }
  }
  if (votes.size === 0) return undefined;
  const score = (s: number) =>
    [s - 1, s, s + 1].reduce((total, x) => total + (votes.get(x) ?? 0), 0);
  return (
    [...votes.keys()].reduce((a, b) => (score(b) > score(a) ? b : a)) * 1000
  );
};

/** Max difference after correcting for the clocks. */
const DEATH_MATCH_MS = 4000;

/** The knockouts of the match with the same ones in the log. */
export const alignLogDeaths = (kills: Kill[], log: PlayerDeath[]) => {
  const aligned = new Map<Kill, PlayerDeath>();
  const offset = logClockOffset(kills, log);
  if (offset === undefined) return aligned;
  const left = new Set(log);
  for (const kill of kills) {
    const distance = (d: PlayerDeath) =>
      Math.abs(d.t - offset - kill.timestamp);
    const nearest = [...left]
      .filter((d) => d.name === kill.victim && distance(d) < DEATH_MATCH_MS)
      .sort((a, b) => distance(a) - distance(b))[0];
    if (!nearest) continue;
    left.delete(nearest);
    aligned.set(kill, nearest);
  }
  return aligned;
};

/** In seconds, 0 if ready. */
export const guardLeft = ({ guardAgo }: PlayerDeath) =>
  guardAgo === undefined ? 0 : Math.max(0, GUARD_RECAST_S - guardAgo);

export type KeyAction = {
  /** Epoch ms, the PC's clock. */
  t: number;
  actionId: number;
  kind: KeyActionKind;
  /** Names without world. */
  actor: string;
  targets: string[];
  /** 0 if none. */
  status: number;
};

export const unpackActions = (
  stats: MatchStats | null | undefined,
  kills: Kill[],
): KeyAction[] => {
  if (!stats) return [];
  const { names, ev } = stats.actions;
  const offset = logClockOffset(kills, stats.deaths) ?? 0;
  return ev.map(
    ([t = 0, actionId = 0, kind, actor = 0, status = 0, ...on]) => ({
      t: t - offset,
      actionId,
      kind: trust<KeyActionKind>(kind),
      actor: names[actor] ?? '',
      status,
      targets: on.map((i) => names[i] ?? ''),
    }),
  );
};

const EXTRA_DAMAGE: Partial<Record<number, number>> = {
  3154: 20, // Chain Saw
  2282: 8, // Embolden
};

/** Of a vulnerability or amplification. */
export const extraDamage = (status: number) => EXTRA_DAMAGE[status] ?? 10;
