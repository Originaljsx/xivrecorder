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

export const HEALING_NOTE =
  'Hover HP Restored to see where it came from. The split is read from ' +
  "your IINACT log and follows the game's own counting: overheal counts, " +
  'heal-over-time ticks go to whoever cast them, and the 3,000 from a ' +
  'Sacred Claim hit goes to the claimed player. "Other" is whatever the ' +
  'log could not account for.';

export const EFFECTIVE_HEALING_NOTE =
  'Effective HP Restored is HP Restored without the overheal: each heal ' +
  'counts only for the HP its target was missing. Worked out from your ' +
  'IINACT log, so heals the log does not show are left out.';

export const HEALING_REDUCED_NOTE =
  "Healing Reduced is the healing a player's healing reductions took " +
  'away from enemies: Sole Survivor (Plunge), Biolytic (Biolysis) and ' +
  'Clawed Muse, 15% each. Heals they do not cut, such as Standard-issue ' +
  'Elixir and heals that come from damage dealt, are left out. Overheal ' +
  'is not taken off.';

/** Healing reduced per status, largest first. */
export const healingReducedByOf = (
  stat: { healingReducedBy?: Record<string, number> } | undefined,
): [string, number][] =>
  Object.entries(stat?.healingReducedBy ?? {}).sort((a, b) => b[1] - a[1]);

export const healingReducedOf = (
  stat: { healingReducedBy?: Record<string, number> } | undefined,
): number => healingReducedByOf(stat).reduce((sum, [, v]) => sum + v, 0);

export const HEALING_RECUPERATE_NOTE =
  'Every job has Recuperate and Standard-issue Elixir. Untick to leave ' +
  'what those two restored out of HP Restored and Effective HP Restored.';

/** An on/off setting shared by every CC Stats view, kept between sessions. */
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

/** Whether Damage Mitigated counts what Guard prevented. */
const guardFlag = flag('ccStats.mitigationCountsGuard');
export const setMitigationCountsGuard = guardFlag.set;
export const useMitigationCountsGuard = guardFlag.use;

/** Whether Damage Dealt adds what the player's amplifications gave others. */
const amplificationFlag = flag('ccStats.damageCountsAmplification', false);
export const setDamageCountsAmplification = amplificationFlag.set;
export const useDamageCountsAmplification = amplificationFlag.use;

/** The Healing Reduced column is off unless ticked. */
const healingReducedFlag = flag('ccStats.showHealingReduced', false);
export const setShowHealingReduced = healingReducedFlag.set;
export const useShowHealingReduced = healingReducedFlag.use;

export const AMPLIFICATION_NOTE =
  "Tick to add to each player's Damage Dealt the extra damage other " +
  "players dealt because of that player's damage amplifications: a " +
  'Toxikon or Chain Stratagem on an enemy, an Embolden or Frontline March ' +
  'on an ally. Nothing is taken off the players who dealt it, and a ' +
  "player's own hits are not counted twice. Team totals do not change. " +
  'Covers direct hits only, not damage over time. Hover Damage Dealt to ' +
  'see what each amplification added.';

/** What each amplification added to other players' damage, largest first. */
export const amplifiedByOf = (
  stat: { amplifiedBy?: Record<string, number> } | undefined,
): [string, number][] =>
  Object.entries(stat?.amplifiedBy ?? {}).sort((a, b) => b[1] - a[1]);

/** Whether HP Restored counts what Recuperate restored. */
const recuperateFlag = flag('ccStats.healingCountsRecuperate');
export const setHealingCountsRecuperate = recuperateFlag.set;
export const useHealingCountsRecuperate = recuperateFlag.use;

/** What to take off a player's HP Restored for the Recuperate setting. */
export const recuperateOff = (
  stat: CCLogShieldStat | undefined,
  withRecuperate: boolean,
) => (withRecuperate ? 0 : (stat?.healedRecuperate ?? 0));

/**
 * Where a player's HP Restored came from, largest first, with what the log
 * could not account for as "Other". `restored` is the scoreboard's number.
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

/** [name, effective, all] per heal that counts, most effective first. */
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

/** A player's HP Restored without overheal. */
export const effectiveHealingOf = (
  stat: CCLogShieldStat | undefined,
  withRecuperate: boolean,
) =>
  effectiveHealingByOf(stat, withRecuperate).reduce((sum, [, v]) => sum + v, 0);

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
    .filter(([name]) => withGuard || !stat?.mitigatedGuardNames?.includes(name))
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
  /** HP restored without overheal. */
  healed: number;
  /** The same without Recuperate and the Elixir. */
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
/** Share of the shields a player cast that went on to absorb damage. */
export const shieldEfficiency = (a: ShieldAgg) =>
  a.given ? a.effective / a.given : NaN;
