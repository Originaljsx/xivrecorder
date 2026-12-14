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
  'only: damage over time and attacks nullified outright are not counted.';

export const MITIGATION_SHIELDS_NOTE =
  'Damage Mitigated also counts hits a shield absorbed: with 50% ' +
  'mitigation up, a shield that soaked 5,000 stopped a 10,000 hit, so ' +
  '5,000 was mitigated. Untick to count only damage that reached HP.';

/**
 * Whether Damage Mitigated counts hits a shield absorbed. One setting for
 * every CC Stats view, kept between sessions.
 */
const SHIELDS_KEY = 'ccStats.mitigationCountsShields';
const shieldListeners = new Set<() => void>();
let countShields = true;
try {
  countShields = window.localStorage.getItem(SHIELDS_KEY) !== '0';
} catch {
  /* no storage */
}

export const setMitigationCountsShields = (v: boolean) => {
  countShields = v;
  try {
    window.localStorage.setItem(SHIELDS_KEY, v ? '1' : '0');
  } catch {
    /* no storage */
  }
  shieldListeners.forEach((l) => l());
};

export const useMitigationCountsShields = () =>
  useSyncExternalStore(
    (l) => {
      shieldListeners.add(l);
      return () => shieldListeners.delete(l);
    },
    () => countShields,
  );

/** A player's Damage Mitigated, with or without the part behind shields. */
export const mitigatedOf = (
  stat: CCLogShieldStat | undefined,
  withShields: boolean,
) => {
  const all = stat?.mitigated ?? 0;
  return withShields ? all : Math.max(0, all - (stat?.mitigatedShield ?? 0));
};

/** The same per status, largest first. */
export const mitigatedByOf = (
  stat: CCLogShieldStat | undefined,
  withShields: boolean,
) =>
  Object.entries(stat?.mitigatedBy ?? {})
    .map(
      ([name, v]) =>
        [
          name,
          withShields ? v : v - (stat?.mitigatedShieldBy?.[name] ?? 0),
        ] as [string, number],
    )
    .filter(([, v]) => v >= 1)
    .sort((a, b) => b[1] - a[1]);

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
  /** Of that, the part worked out from damage a shield absorbed. */
  mitigatedShield: number;
};

export const newShieldAgg = (): ShieldAgg => ({
  matches: 0,
  given: 0,
  effective: 0,
  absorbed: 0,
  blocked: 0,
  mitigated: 0,
  mitigatedShield: 0,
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
  a.mitigatedShield += stat.mitigatedShield ?? 0;
};

const per = (v: number, a: ShieldAgg) => (a.matches ? v / a.matches : NaN);

export const shieldingPerMatch = (a: ShieldAgg) => per(a.effective, a);
export const shieldsGivenPerMatch = (a: ShieldAgg) => per(a.given, a);
export const absorbedPerMatch = (a: ShieldAgg) => per(a.absorbed, a);
export const blockedPerMatch = (a: ShieldAgg) => per(a.blocked, a);
export const mitigatedPerMatch = (a: ShieldAgg, withShields = true) =>
  per(
    withShields ? a.mitigated : Math.max(0, a.mitigated - a.mitigatedShield),
    a,
  );
/** Share of the shields a player cast that went on to absorb damage. */
export const shieldEfficiency = (a: ShieldAgg) =>
  a.given ? a.effective / a.given : NaN;
