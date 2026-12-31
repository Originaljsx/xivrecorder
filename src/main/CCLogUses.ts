/**
 * Counts how often a job's ability was used and how often it went to waste,
 * from the IINACT log.
 */
import type { LogLine } from 'parsing/logLine';
import { CCLogUses } from './types';
import { MatchTracker, addTo, isPlayer, statusOf } from './ccLog';

/** Actions are logged on use and on hit. */
const MERGE_MS = 1500;
/** Both last 10s, and show up at most 1s after the action. */
const LAND_MS = 1500;
const PAEAN_MS = 10_000 + LAND_MS;
/** A barrier gone with more than this left was used up. */
const EXPIRY_MS = 750;

const PAEAN = 29400;
const RADIANT_AEGIS = 29670;
/** What the Warden's Paean turns into when it removes or blocks something. */
const WARDENS_GRACE = 2178;
const AEGIS_STATUS = 3224;

type Use = {
  t: number;
  src: string;
  tgt: string;
  action: number;
  worked: boolean;
  until?: number;
};

export default class UseTracker extends MatchTracker {
  private uses: Use[] = [];

  /** Radiant Aegis in the client's language. */
  public aegisName = '';

  protected clear() {
    this.uses = [];
  }

  protected begin() {
    this.uses = [];
  }

  private last(action: number, src: string, tgt: string) {
    return this.uses.findLast(
      (u) => u.action === action && u.src === src && u.tgt === tgt,
    );
  }

  private action(f: LogLine, t: number) {
    const action = parseInt(f[4], 16);
    if (action !== PAEAN && action !== RADIANT_AEGIS) return;
    const [src, tgt] = [f[2], f[6]];
    if (!this.counting || !isPlayer(src) || !isPlayer(tgt)) return;
    if (action === RADIANT_AEGIS) this.aegisName = f[5];
    const before = this.last(action, src, tgt);
    if (before && t - before.t <= MERGE_MS) return;
    this.uses.push({ t, src, tgt, action, worked: false });
  }

  protected line(f: LogLine, t: number) {
    if (f[0] === '21' || f[0] === '22') this.action(f, t);
    if (f[0] !== '26' && f[0] !== '30') return;
    const { status, src, tgt, secs } = statusOf(f);
    const gained = f[0] === '26';
    if (status === WARDENS_GRACE && gained) {
      const use = this.last(PAEAN, src, tgt);
      if (use && t - use.t <= PAEAN_MS) use.worked = true;
    } else if (status === AEGIS_STATUS) {
      const use = this.last(RADIANT_AEGIS, src, tgt);
      if (!use) return;
      if (!gained) {
        if (use.until && t < use.until - EXPIRY_MS) use.worked = true;
      } else if (!use.until && t - use.t <= LAND_MS) {
        // Only the first, the log can repeat active statuses.
        use.until = t + secs * 1000;
      }
    }
  }

  /** By character name. */
  result(): Record<string, CCLogUses> {
    const out: Record<string, CCLogUses> = {};
    this.uses.forEach((u) => {
      const mine = (out[this.names.get(u.src) ?? ''] ??= {});
      const use = (mine[u.action] ??= [0, {}]);
      use[0] += 1;
      if (!u.worked) addTo(use[1], this.names.get(u.tgt) ?? '', 1);
    });
    return out;
  }
}
