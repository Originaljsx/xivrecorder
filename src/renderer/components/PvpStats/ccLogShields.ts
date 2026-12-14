/**
 * Shield (barrier) stats, which neither the game's scoreboard nor PvpStats
 * record: how much shield each player handed out, how much of it actually
 * absorbed damage, and how much damage shields absorbed for them. Read from
 * the IINACT log; see src/main/CCLogShields.ts.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { CCLogShieldStat, PvpStatsMatch } from 'main/types';

export type LogShieldMap = Record<
  string,
  Record<string, CCLogShieldStat> | null
>;

export const SHIELD_NOTE =
  'Shield columns come from your IINACT log, so only matches with a log ' +
  'count. Total Shielding is every shield the player cast, on anyone; ' +
  'Effective Shielding is the part of it that absorbed damage. Pet and ' +
  'turret shields go to their owner. The game only reports shields in ' +
  'whole percents of max HP, so a single shield can be off by a few ' +
  'hundred HP; totals even out.';

export const MITIGATION_NOTE =
  "Damage Mitigated is the damage a player's reductions prevented, on " +
  'anyone: their own Guard or Chiten, a Phalanx on the party, a Horrid ' +
  'Roar on an enemy. It is worked out per hit from the damage that got ' +
  'through and the reductions in play, from your IINACT log. Direct hits ' +
  'only, not damage over time. Hits that Mesotes nullified count as what ' +
  'that action usually does.';

export const MITIGATION_GUARD_NOTE =
  'Every job has Guard. Untick to leave what Guard prevented out of ' +
  'Damage Mitigated.';

/**
 * Whether Damage Mitigated counts what Guard prevented. One setting for
 * every CC Stats view, kept between sessions.
 */
const GUARD_KEY = 'ccStats.mitigationCountsGuard';
const guardListeners = new Set<() => void>();
let countGuard = true;
try {
  countGuard = window.localStorage.getItem(GUARD_KEY) !== '0';
} catch {
  /* no storage */
}

export const setMitigationCountsGuard = (v: boolean) => {
  countGuard = v;
  try {
    window.localStorage.setItem(GUARD_KEY, v ? '1' : '0');
  } catch {
    /* no storage */
  }
  guardListeners.forEach((l) => l());
};

export const useMitigationCountsGuard = () =>
  useSyncExternalStore(
    (l) => {
      guardListeners.add(l);
      return () => guardListeners.delete(l);
    },
    () => countGuard,
  );

/** A player's Damage Mitigated, with or without Guard. */
export const mitigatedOf = (
  stat: CCLogShieldStat | undefined,
  withGuard: boolean,
) => {
  const all = stat?.mitigated ?? 0;
  return withGuard ? all : Math.max(0, all - (stat?.mitigatedGuard ?? 0));
};

/** The same per status, largest first. */
export const mitigatedByOf = (
  stat: CCLogShieldStat | undefined,
  withGuard: boolean,
) =>
  Object.entries(stat?.mitigatedBy ?? {})
    .filter(
      ([name]) => withGuard || !stat?.mitigatedGuardNames?.includes(name),
    )
    .sort((x, y) => y[1] - x[1]);

const request = (m: PvpStatsMatch) =>
  m.matchStart && m.matchEnd
    ? { id: m.id, start: m.matchStart, end: m.matchEnd }
    : null;

/**
 * Shield totals per match id, by character name (null = no IINACT log
 * covers the match). Undefined while loading.
 */
export const useLogShields = (
  matches: PvpStatsMatch[],
  enabled = true,
): LogShieldMap | undefined => {
  const [data, setData] = useState<LogShieldMap | undefined>();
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
      .getPvpStatsLogShields(reqs)
      .then((r) => live && setData(r))
      .catch(() => live && setData({}));
    return () => {
      live = false;
    };
  }, [matches, enabled]);
  return data;
};

export type ShieldAgg = {
  /** Matches covered by a log (whether or not the player shielded). */
  matches: number;
  given: number;
  effective: number;
  absorbed: number;
  blocked: number;
  /** Damage the player's mitigation prevented. */
  mitigated: number;
  /** Of that, what Guard prevented. */
  mitigatedGuard: number;
};

export const newShieldAgg = (): ShieldAgg => ({
  matches: 0,
  given: 0,
  effective: 0,
  absorbed: 0,
  blocked: 0,
  mitigated: 0,
  mitigatedGuard: 0,
});

/** Add one player's match; `stat` is undefined if they had no shields. */
export const addShields = (a: ShieldAgg, stat?: CCLogShieldStat) => {
  a.matches += 1;
  if (!stat) return;
  a.given += stat.given;
  a.effective += stat.effective;
  a.absorbed += stat.absorbed;
  a.blocked += stat.blocked;
  a.mitigated += stat.mitigated ?? 0;
  a.mitigatedGuard += stat.mitigatedGuard ?? 0;
};

const per = (v: number, a: ShieldAgg) => (a.matches ? v / a.matches : NaN);

export const shieldingPerMatch = (a: ShieldAgg) => per(a.effective, a);
export const shieldsGivenPerMatch = (a: ShieldAgg) => per(a.given, a);
export const absorbedPerMatch = (a: ShieldAgg) => per(a.absorbed, a);
export const blockedPerMatch = (a: ShieldAgg) => per(a.blocked, a);
export const mitigatedPerMatch = (a: ShieldAgg, withGuard = true) =>
  per(
    withGuard ? a.mitigated : Math.max(0, a.mitigated - a.mitigatedGuard),
    a,
  );
/** Share of the shields a player cast that went on to absorb damage. */
export const shieldEfficiency = (a: ShieldAgg) =>
  a.given ? a.effective / a.given : NaN;
