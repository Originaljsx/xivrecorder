/**
 * Counts how often a job's ability was used and how often it went to waste,
 * from the IINACT log.
 */
import { CCLogUses } from './types';

const START = '40000001';
const END = '40000002';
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

const isPlayer = (id: string | undefined) =>
  Boolean(id && id.length === 8 && id.startsWith('10'));

export default class UseTracker {
  private names = new Map<string, string>();

  private uses: Use[] = [];

  /** Radiant Aegis in the client's language. */
  public aegisName = '';

  private counting = false;

  private ended = false;

  constructor(private matchStart: number) {}

  private last(action: number, src: string, tgt: string): Use | undefined {
    return [...this.uses]
      .reverse()
      .find((u) => u.action === action && u.src === src && u.tgt === tgt);
  }

  add(f: string[], t: number) {
    if (this.ended) return;
    switch (f[0]) {
      case '01':
        if (t <= this.matchStart + 30_000) {
          this.names.clear();
          this.uses = [];
          this.counting = false;
        } else {
          this.ended = true;
        }
        break;
      case '33':
        if (f[3] === START) {
          this.uses = [];
          this.counting = true;
        } else if (f[3] === END && t > this.matchStart - 20_000) {
          // Ignore the end of the previous match.
          this.ended = true;
        }
        break;
      case '21':
      case '22': {
        const action = parseInt(f[4], 16);
        if (action !== PAEAN && action !== RADIANT_AEGIS) break;
        const [src, tgt] = [f[2], f[6]];
        if (!this.counting || !isPlayer(src) || !isPlayer(tgt)) break;
        this.names.set(src, f[3]);
        this.names.set(tgt, f[7]);
        if (action === RADIANT_AEGIS) this.aegisName = f[5];
        const before = this.last(action, src, tgt);
        if (before && t - before.t <= MERGE_MS) break;
        this.uses.push({ t, src, tgt, action, worked: false });
        break;
      }
      case '26': {
        const status = parseInt(f[2], 16);
        if (status === WARDENS_GRACE) {
          const use = this.last(PAEAN, f[5], f[7]);
          if (use && t - use.t <= PAEAN_MS) use.worked = true;
        } else if (status === AEGIS_STATUS) {
          const use = this.last(RADIANT_AEGIS, f[5], f[7]);
          // The log can repeat active statuses.
          if (use && !use.until && t - use.t <= LAND_MS) {
            use.until = t + (Number(f[4]) || 0) * 1000;
          }
        }
        break;
      }
      case '30': {
        if (parseInt(f[2], 16) !== AEGIS_STATUS) break;
        const use = this.last(RADIANT_AEGIS, f[5], f[7]);
        if (use?.until && t < use.until - EXPIRY_MS) use.worked = true;
        break;
      }
      default:
    }
  }

  /** By character name. */
  result(): Record<string, CCLogUses> {
    const out: Record<string, CCLogUses> = {};
    this.uses.forEach((u) => {
      const name = this.names.get(u.src)!;
      out[name] = out[name] ?? {};
      const [total, wasted] = out[name][u.action] ?? [0, {}];
      if (!u.worked) {
        const on = this.names.get(u.tgt)!;
        wasted[on] = (wasted[on] ?? 0) + 1;
      }
      out[name][u.action] = [total + 1, wasted];
    });
    return out;
  }
}
