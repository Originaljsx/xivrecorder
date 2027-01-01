/** The advanced stats, with names in the app's language. */
import {
  ACTIONS,
  ELIXIR,
  RECUPERATE,
  STATUS_HEAL,
  STATUSES,
  type PlayerStats,
} from 'pvp-log';
import { lang } from '../lang';
import type { MatchStats, PlayerLogStat } from '../types';
import type { LogPart } from './build';

const GUARD = 3054;
const RADIANT_AEGIS = 3224;

const actionName = (id: string | number) =>
  ACTIONS[id]?.[lang] ?? `Action ${id}`;
const statusName = (id: string | number) =>
  STATUSES[id]?.[lang] ?? `Status ${id}`;
/** See STATUS_HEAL. */
const healName = (id: string) =>
  Number(id) > STATUS_HEAL
    ? statusName(Number(id) - STATUS_HEAL)
    : actionName(id);

/** Different IDs can have the same name. */
const named = (by: Record<string, number>, nameOf: (id: string) => string) => {
  const sums: Record<string, number> = {};
  for (const [id, n] of Object.entries(by)) {
    sums[nameOf(id)] = (sums[nameOf(id)] ?? 0) + n;
  }
  return sums;
};

const logStat = (
  { shields, mitigated, amplified, healed, uses }: PlayerStats,
  nameOf: (id: string) => string,
): PlayerLogStat => {
  const by: PlayerLogStat['by'] = {};
  const aegis = shields?.by[RADIANT_AEGIS];
  for (const [id, [given, effective, casts]] of Object.entries(
    shields?.by ?? {},
  )) {
    const [a = 0, b = 0, c = 0] = by[statusName(id)] ?? [];
    by[statusName(id)] = [a + given, b + effective, c + casts];
  }
  return {
    given: shields?.given ?? 0,
    effective: shields?.effective ?? 0,
    absorbed: shields?.absorbed ?? 0,
    blocked: shields?.blocked ?? 0,
    by,
    ...(aegis?.[2] && { aegisAbsorbed: Math.round(aegis[1] / aegis[2]) }),
    ...(mitigated && {
      mitigated: mitigated.total,
      mitigatedBy: named(mitigated.by, statusName),
      mitigatedGuard: mitigated.guard,
      mitigatedGuardNames: [statusName(GUARD)],
    }),
    ...(amplified && {
      amplified: amplified.total,
      amplifiedBy: named(amplified.by, statusName),
    }),
    ...(healed && {
      healedBy: named(healed.by, healName),
      healedEffectiveBy: named(healed.effectiveBy, healName),
      healingReducedBy: named(healed.reducedBy, statusName),
      healedRecuperate: healed.recuperate,
      healedRecuperateNames: [RECUPERATE, ELIXIR].map(actionName),
    }),
    ...(uses && {
      uses: Object.fromEntries(
        Object.entries(uses).map(([id, [used, wasted]]) => [
          id,
          [used, named(wasted, nameOf)],
        ]),
      ),
    }),
  };
};

export const buildStats = (log: LogPart): MatchStats => {
  const names = new Map(log.players.map((p) => [p.id, p.name]));
  const nameOf = (id: string) => names.get(id) ?? '';
  const indexes = new Map(log.players.map((p, i) => [p.id, i]));
  const indexOf = (id: string) => indexes.get(id) ?? -1;
  return {
    deaths: log.deaths.map(({ player, t, mp, guardAgo }) => ({
      name: nameOf(player),
      t,
      ...(mp !== undefined && { mp }),
      ...(guardAgo !== undefined && { guardAgo }),
    })),
    shields: Object.fromEntries(
      Object.entries(log.stats).map(([id, stat]) => [
        nameOf(id),
        logStat(stat, nameOf),
      ]),
    ),
    actions: {
      names: log.players.map((p) => p.name),
      ev: log.keyActions.map((a) => [
        a.t,
        a.action,
        a.kind,
        indexOf(a.actor),
        a.status,
        ...a.targets.map(indexOf),
      ]),
    },
  };
};
