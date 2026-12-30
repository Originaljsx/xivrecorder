/**
 * Shield, mitigation and healing stats from the IINACT log. See
 * src/main/CCLogShields.ts.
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
  'only, not damage over time. Hits that Mesotes or Hallowed Ground ' +
  'nullified count as what that action usually does.';

/** Same text as in the plugin. */
export const COLUMN_TIPS = {
  given:
    'All barriers the player cast on anyone, including unused ones.\n\n' +
    'Estimated from the shield gauge, which the game only gives as a whole ' +
    'percent of max HP. A single barrier can be off by a few hundred HP.',
  effective: 'Damage absorbed by barriers the player cast on anyone.',
  absorbed: 'Damage that barriers from anyone absorbed for this player.',
  blocked: 'Damage this player dealt that enemy barriers absorbed.',
  mitigated:
    "Damage prevented by the player's damage reductions, such as Guard, " +
    'Chiten, Phalanx on the party or Horrid Roar on an enemy.\n\nCalculated ' +
    'per hit from the damage that got through. Hits nullified by Mesotes ' +
    "or Hallowed Ground count as that action's usual damage. Direct hits " +
    'only, no damage over time.',
};

export const MITIGATION_GUARD_NOTE =
  'Includes damage prevented by Guard, which every job has.';

export const EFFECTIVE_HEALING_NOTE = 'HP Restored minus overhealing.';

export const HEALING_REDUCED_NOTE =
  "Enemy healing cut by the player's Sole Survivor (Plunge), Biolytic " +
  '(Biolysis) and Clawed Muse, 15% each.\n\nCalculated from each heal that ' +
  'landed on an affected player, overhealing included. Standard-issue ' +
  "Elixir and heals that come from damage dealt aren't reduced, so they " +
  "don't count.";

/** Largest first. */
export const healingReducedByOf = (
  stat: { healingReducedBy?: Record<string, number> } | undefined,
): [string, number][] =>
  Object.entries(stat?.healingReducedBy ?? {}).sort((a, b) => b[1] - a[1]);

export const healingReducedOf = (
  stat: { healingReducedBy?: Record<string, number> } | undefined,
): number => healingReducedByOf(stat).reduce((sum, [, v]) => sum + v, 0);

export const HEALING_RECUPERATE_NOTE =
  'Includes healing from Recuperate and Standard-issue Elixir, which every ' +
  'job has.';

/** On/off setting shared by all CC Stats views, saved in localStorage. */
const flag = (key: string, fallback = true) => {
  const listeners = new Set<() => void>();
  let value = fallback;
  try {
    const stored = window.localStorage.getItem(key);
    if (stored !== null) value = stored !== '0';
  } catch {
    /* no storage */
  }
  const set = (v: boolean) => {
    value = v;
    try {
      window.localStorage.setItem(key, v ? '1' : '0');
    } catch {
      /* no storage */
    }
    listeners.forEach((l) => l());
  };
  const use = () =>
    useSyncExternalStore(
      (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
      () => value,
    );
  return { set, use };
};

const advancedFlag = flag('ccStats.advancedScoreboard');
export const setAdvancedScoreboard = advancedFlag.set;
export const useAdvancedScoreboard = advancedFlag.use;

const resourcesFlag = flag('ccStats.showKnockoutResources');
export const setShowKnockoutResources = resourcesFlag.set;
export const useShowKnockoutResources = resourcesFlag.use;

const guardFlag = flag('ccStats.mitigationCountsGuard');
export const setMitigationCountsGuard = guardFlag.set;
export const useMitigationCountsGuard = guardFlag.use;

const amplificationFlag = flag('ccStats.damageCountsAmplification', false);
export const setDamageCountsAmplification = amplificationFlag.set;
export const useDamageCountsAmplification = amplificationFlag.use;

export const AMPLIFICATION_NOTE =
  "Adds the extra damage other players dealt because of this player's " +
  'buffs and debuffs, like Toxikon, Chain Stratagem, Embolden or Frontline ' +
  "March.\n\nIt isn't removed from the players who dealt it, and team " +
  'totals stay the same. Direct hits only, no damage over time.\n\nHover ' +
  'Damage Dealt for a breakdown.';

const shieldDamageFlag = flag('ccStats.damageCountsShields', false);
export const setDamageCountsShields = shieldDamageFlag.set;
export const useDamageCountsShields = shieldDamageFlag.use;

export const SHIELD_DAMAGE_NOTE =
  'Adds the damage enemy shields absorbed, which the game leaves out. Team ' +
  'totals include it too.\n\nEstimated from the shield gauge, which the ' +
  'game only gives as a whole percent of max HP.\n\nHover Damage Dealt for ' +
  'a breakdown.';

/** Largest first. */
export const amplifiedByOf = (
  stat: { amplifiedBy?: Record<string, number> } | undefined,
): [string, number][] =>
  Object.entries(stat?.amplifiedBy ?? {}).sort((a, b) => b[1] - a[1]);

const recuperateFlag = flag('ccStats.healingCountsRecuperate');
export const setHealingCountsRecuperate = recuperateFlag.set;
export const useHealingCountsRecuperate = recuperateFlag.use;

/** Amount to subtract if the Recuperate setting is off. */
export const recuperateOff = (
  stat: CCLogShieldStat | undefined,
  withRecuperate: boolean,
) => (withRecuperate ? 0 : (stat?.healedRecuperate ?? 0));

/**
 * Largest first. `restored` is from the scoreboard, and anything not in the log
 * goes to "Other".
 */
export const healedByOf = (
  stat: CCLogShieldStat | undefined,
  withRecuperate: boolean,
  restored: number,
): [string, number][] => {
  if (!stat?.healedBy) return [];
  const all = Object.entries(stat.healedBy);
  const known = all.reduce((sum, [, v]) => sum + v, 0);
  const by = all
    .filter(
      ([name]) => withRecuperate || !stat.healedRecuperateNames?.includes(name),
    )
    .sort((x, y) => y[1] - x[1]);
  const other = restored - known;
  if (other >= 1) by.push(['Other', other]);
  return by;
};

/** [name, effective, all], most effective first. */
export const effectiveHealingByOf = (
  stat: CCLogShieldStat | undefined,
  withRecuperate: boolean,
): [string, number, number][] =>
  Object.entries(stat?.healedBy ?? {})
    .filter(
      ([name]) =>
        withRecuperate || !stat?.healedRecuperateNames?.includes(name),
    )
    .map(([name, all]): [string, number, number] => [
      name,
      stat?.healedEffectiveBy?.[name] ?? 0,
      all,
    ])
    .sort((x, y) => y[1] - x[1]);

/** Without overheal. */
export const effectiveHealingOf = (
  stat: CCLogShieldStat | undefined,
  withRecuperate: boolean,
) =>
  effectiveHealingByOf(stat, withRecuperate).reduce((sum, [, v]) => sum + v, 0);

export const mitigatedOf = (
  stat: CCLogShieldStat | undefined,
  withGuard: boolean,
) => {
  const all = stat?.mitigated ?? 0;
  return withGuard ? all : Math.max(0, all - (stat?.mitigatedGuard ?? 0));
};

/** By status, largest first. */
export const mitigatedByOf = (
  stat: CCLogShieldStat | undefined,
  withGuard: boolean,
) =>
  Object.entries(stat?.mitigatedBy ?? {})
    .filter(([name]) => withGuard || !stat?.mitigatedGuardNames?.includes(name))
    .sort((x, y) => y[1] - x[1]);

const request = (m: PvpStatsMatch) =>
  m.matchStart && m.matchEnd
    ? { id: m.id, start: m.matchStart, end: m.matchEnd }
    : null;

/** By match id, null if no log covers it. Undefined while loading. */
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
  /** Matches covered by a log. */
  matches: number;
  given: number;
  effective: number;
  absorbed: number;
  blocked: number;
  mitigated: number;
  /** Part of `mitigated` from Guard. */
  mitigatedGuard: number;
  /** Without overheal. */
  healed: number;
  healedNoRecuperate: number;
};

export const newShieldAgg = (): ShieldAgg => ({
  matches: 0,
  given: 0,
  effective: 0,
  absorbed: 0,
  blocked: 0,
  mitigated: 0,
  mitigatedGuard: 0,
  healed: 0,
  healedNoRecuperate: 0,
});

/** `stat` is undefined if they had no shields. */
export const addShields = (a: ShieldAgg, stat?: CCLogShieldStat) => {
  a.matches += 1;
  if (!stat) return;
  a.given += stat.given;
  a.effective += stat.effective;
  a.absorbed += stat.absorbed;
  a.blocked += stat.blocked;
  a.mitigated += stat.mitigated ?? 0;
  a.mitigatedGuard += stat.mitigatedGuard ?? 0;
  a.healed += effectiveHealingOf(stat, true);
  a.healedNoRecuperate += effectiveHealingOf(stat, false);
};

const per = (v: number, a: ShieldAgg) => (a.matches ? v / a.matches : NaN);

export const shieldingPerMatch = (a: ShieldAgg) => per(a.effective, a);
export const shieldsGivenPerMatch = (a: ShieldAgg) => per(a.given, a);
export const absorbedPerMatch = (a: ShieldAgg) => per(a.absorbed, a);
export const blockedPerMatch = (a: ShieldAgg) => per(a.blocked, a);
export const mitigatedPerMatch = (a: ShieldAgg, withGuard = true) =>
  per(withGuard ? a.mitigated : Math.max(0, a.mitigated - a.mitigatedGuard), a);
export const effectiveHealingPerMatch = (a: ShieldAgg, withRecuperate = true) =>
  per(withRecuperate ? a.healed : a.healedNoRecuperate, a);
/** Share of shields given that absorbed damage. */
export const shieldEfficiency = (a: ShieldAgg) =>
  a.given ? a.effective / a.given : NaN;
