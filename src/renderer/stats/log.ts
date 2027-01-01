/** Stats from the IINACT log, which PvpStats doesn't have. */
import {
  KeyActionKind,
  type CCLogDeath,
  type CCLogShieldStat,
  type CCLogStats,
  type PvpStatsKill,
  type PvpStatsMatch,
} from 'main/types';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api } from '../ipc';
import { trust } from 'utils/trust';

/** By match id, null if no log covers it. */
export type LogStats = Partial<Record<string, CCLogStats | null>>;

/** Undefined while loading, which is slow the first time. */
export const useLogStats = (matches: PvpStatsMatch[], enabled = true) => {
  const [stats, setStats] = useState<LogStats>();
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    const requests = matches.flatMap(({ id, matchStart, matchEnd }) =>
      matchStart && matchEnd ? { id, start: matchStart, end: matchEnd } : [],
    );
    void api
      .getLogStats(requests)
      .catch(() => ({}))
      .then((result) => live && setStats(result));
    return () => {
      live = false;
    };
  }, [matches, enabled]);
  return stats;
};

const FLAGS = {
  advancedScoreboard: true,
  showKnockoutResources: true,
  mitigationCountsGuard: true,
  healingCountsRecuperate: true,
  damageCountsAmplification: false,
  damageCountsShields: false,
};
type Flag = keyof typeof FLAGS;

const flagListeners = new Set<() => void>();
const subscribeToFlags = (listener: () => void) => {
  flagListeners.add(listener);
  return () => flagListeners.delete(listener);
};

/** Saved, and the same in all CC Stats views. */
export const useFlag = (flag: Flag) => {
  const key = `ccStats.${flag}`;
  const value = useSyncExternalStore(subscribeToFlags, () => {
    const stored = localStorage.getItem(key);
    return stored === null ? FLAGS[flag] : stored !== '0';
  });
  const set = (on: boolean) => {
    localStorage.setItem(key, on ? '1' : '0');
    flagListeners.forEach((listener) => listener());
  };
  return [value, set] as const;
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
  stat: CCLogShieldStat,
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

export const NO_SHIELDS: CCLogShieldStat = {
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
 * How far the log's clock (server) is ahead of PvpStats' (PC) in ms, from the
 * knockouts. Undefined if there are none to compare.
 */
const logClockOffset = (kills: PvpStatsKill[], log: CCLogDeath[]) => {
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

/** The knockouts of PvpStats with the same ones in the log. */
export const alignLogDeaths = (kills: PvpStatsKill[], log: CCLogDeath[]) => {
  const aligned = new Map<PvpStatsKill, CCLogDeath>();
  const offset = logClockOffset(kills, log);
  if (offset === undefined) return aligned;
  const left = new Set(log);
  for (const kill of kills) {
    const distance = (d: CCLogDeath) => Math.abs(d.t - offset - kill.timestamp);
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
export const guardLeft = ({ guardAgo }: CCLogDeath) =>
  guardAgo === undefined ? 0 : Math.max(0, GUARD_RECAST_S - guardAgo);

export const deathStats = (deaths: CCLogDeath[]) => {
  const mps = deaths.flatMap(({ mp }) => mp ?? []);
  return {
    deaths: deaths.length,
    /** Deaths with an MP reading. */
    mpDeaths: mps.length,
    averageMp: mps.reduce((a, b) => a + b, 0) / mps.length,
    /** With enough MP left for it. */
    recuperate: mps.filter((mp) => mp >= RECUPERATE_MP).length,
    guardReady: deaths.filter((d) => d.guardAgo === undefined).length,
  };
};

export type KeyAction = {
  /** Epoch ms, PvpStats' clock. */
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
  stats: CCLogStats | null | undefined,
  kills: PvpStatsKill[],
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

export const LOG_NOTES = {
  shields:
    'Shield columns come from your IINACT log, so only matches with a log ' +
    'count. Total Shielding is every shield the player cast, on anyone; ' +
    'Effective Shielding is the part of it that absorbed damage. Pet and ' +
    'turret shields go to their owner. The game only reports shields in ' +
    'whole percents of max HP, so a single shield can be off by a few ' +
    'hundred HP; totals even out.',
  mitigation:
    "Damage Mitigated is the damage a player's reductions prevented, on " +
    'anyone: their own Guard or Chiten, a Phalanx on the party, a Horrid ' +
    'Roar on an enemy. It is worked out per hit from the damage that got ' +
    'through and the reductions in play, from your IINACT log. Direct hits ' +
    'only, not damage over time. Hits that Mesotes or Hallowed Ground ' +
    'nullified count as what that action usually does.',
  guard: 'Includes damage prevented by Guard, which every job has.',
  recuperate:
    'Includes healing from Recuperate and Standard-issue Elixir, which every ' +
    'job has.',
};
