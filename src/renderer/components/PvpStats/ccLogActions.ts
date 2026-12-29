/**
 * Defensive cooldowns and crowd control for the match timeline, which
 * PvpStats does not record (it keeps limit breaks only). Read from the
 * IINACT log; see src/main/CCLogActions.ts.
 */
import { useEffect, useState } from 'react';
import { CCLogActions, PvpStatsMatch } from 'main/types';

/** Mirrors KeyActionKind in src/main/CCLogActions.ts. */
export const KA_DEFENSIVE = 0;
export const KA_CONTROL = 1;
export const KA_HINDER = 2;
export const KA_GUARD = 3;
export const KA_GUARD_CRACK = 4;
export const KA_VULNERABILITY = 5;
export const KA_AMPLIFICATION = 7;

/** Extra damage taken under each vulnerability status, in percent. */
export const VULNERABILITY_PERCENT: Readonly<Record<number, number>> = {
  3154: 20, // Chain Saw
  4283: 10, // Shield Smite
  3029: 10, // Onslaught
  1406: 10, // Chain Stratagem
  1451: 10, // Lord of Crowns
  3113: 10, // Toxikon
  4303: 10, // Dokumori
  4111: 10, // Clawed Muse
};

/** Extra damage dealt under each amplification that is not 10%. */
export const AMPLIFICATION_PERCENT: Readonly<Record<number, number>> = {
  2282: 8, // Embolden
};

export type KeyAction = {
  /** Epoch ms on PvpStats' clock. */
  t: number;
  actionId: number;
  kind: number;
  /** Character names, without home world. */
  actor: string;
  targets: string[];
  /** The control status landed, 0 if none. */
  status: number;
};

/** Undefined while loading, null when no IINACT log covers the match. */
export const useLogActions = (
  match: PvpStatsMatch,
): CCLogActions | null | undefined => {
  const [data, setData] = useState<CCLogActions | null | undefined>();
  useEffect(() => {
    let live = true;
    setData(undefined);
    if (!match.matchStart || !match.matchEnd) {
      setData(null);
      return undefined;
    }
    window.electron.ipcRenderer
      .getPvpStatsLogActions([
        { id: match.id, start: match.matchStart, end: match.matchEnd },
      ])
      .then((r) => live && setData(r[match.id] ?? null))
      .catch(() => live && setData(null));
    return () => {
      live = false;
    };
  }, [match.id, match.matchStart, match.matchEnd]);
  return data;
};

/**
 * Unpack the log's events onto PvpStats' clock. `offset` is how far the
 * log's clock runs ahead (see logClockOffset).
 */
export const unpackActions = (
  a: CCLogActions | null | undefined,
  offset: number,
): KeyAction[] =>
  (a?.ev ?? []).map((e) => ({
    t: e[0] - offset,
    actionId: e[1],
    kind: e[2],
    actor: a!.names[e[3]] ?? '',
    status: e[4],
    targets: e.slice(5).map((i) => a!.names[i] ?? ''),
  }));
