/** Shared by everything that follows a CC match through the log. */

import type { LogLine } from './line';

export const isPlayer = (id: string) => id.length === 8 && id.startsWith('10');

export const MATCH_START = '40000001';
export const MATCH_END = '40000002';

export type Effect = {
  type: number;
  /** 1 if the target was invulnerable. */
  marker: number;
  amount: number;
  /** Status id, for effects that apply one. */
  status: number;
  /** For those, the last byte of what one tick or the barrier is worth. */
  low: number;
  /** Went to the caster instead of the target. */
  reflected: boolean;
};

export const HEAL = 0x04;
export const STATUS_TARGET = 0x0e;
export const STATUS_SOURCE = 0x0f;
export const isDamage = ({ type }: Effect) =>
  type === 3 || type === 5 || type === 6;

/** Large amounts are byte-scrambled. */
const amountOf = (value: string) => {
  if (value[4] !== '4') return parseInt(value.slice(0, 4), 16);
  const [a = 0, b = 0, , d = 0] =
    value.match(/../g)?.map((byte) => parseInt(byte, 16)) ?? [];
  return (d << 16) | (a << 8) | ((b - d) & 0xff);
};

/** Eight flags and value pairs on action lines. */
const readEffects = (f: LogLine, at: number): Effect[] => {
  const out: Effect[] = [];
  for (let i = at; i < at + 16; i += 2) {
    const flags = parseInt(f[i] ?? '', 16);
    if (!flags) continue;
    const value = (f[i + 1] ?? '').padStart(8, '0');
    out.push({
      type: flags & 0xff,
      marker: (flags >> 8) & 0x0f,
      amount: amountOf(value) || 0,
      status: parseInt(value.slice(0, 4), 16) || 0,
      low: (flags >> 8) & 0xff,
      reflected: (parseInt(value.charAt(4), 16) & 0x8) !== 0,
    });
  }
  return out;
};

/** Several trackers ask for the same line. */
let latest: { f?: LogLine; at: number; effects: Effect[] } = {
  at: 0,
  effects: [],
};
export const effectsOf = (f: LogLine, at = 8) => {
  if (latest.f !== f || latest.at !== at) {
    latest = { f, at, effects: readEffects(f, at) };
  }
  return latest.effects;
};

/** Lines 26 and 30. */
export const statusOf = (f: LogLine) => ({
  status: parseInt(f[2], 16) || 0,
  secs: Number(f[4]) || 0,
  src: f[5],
  tgt: f[7],
  stacks: parseInt(f[9], 16) || 0,
});

/** `grace` is for a missing "wears off" line. */
export const expiry = (t: number, secs: number, grace = 0) =>
  secs > 0 && secs < 3600 ? t + secs * 1000 + grace : Infinity;

export type Amounts = Record<string, number>;

export const addTo = (to: Amounts, key: string, n: number) => {
  to[key] = (to[key] ?? 0) + n;
};

export const sumOf = (from: Amounts) =>
  Object.values(from).reduce((a, b) => a + b, 0);

export const rounded = (from: Amounts): Amounts =>
  Object.fromEntries(
    Object.entries(from)
      .filter(([, n]) => n >= 1)
      .map(([key, n]) => [key, Math.round(n)]),
  );

export const getOrAdd = <K, V>(map: Map<K, V>, key: K, make: () => V): V => {
  const known = map.get(key);
  if (known !== undefined) return known;
  const made = make();
  map.set(key, made);
  return made;
};

/** Follows one match through the log. */
export abstract class MatchTracker {
  /** Pet or turret id -> owner. */
  private owners = new Map<string, string>();

  protected counting = false;

  private ended = false;

  constructor(private matchStart: number) {}

  /** The arena has loaded, so everything so far was somewhere else. */
  protected abstract clear(): void;

  /** The gates open. */
  protected abstract begin(): void;

  protected abstract line(f: LogLine, t: number): void;

  protected ownerOf(id: string) {
    return this.owners.get(id) ?? id;
  }

  /** The player behind a pet or turret, or the player themselves. */
  protected playerOf(id: string | undefined) {
    const owner = this.ownerOf(id ?? '');
    return isPlayer(owner) ? owner : undefined;
  }

  private learnOwner(f: LogLine) {
    if (f[0] !== '03') return;
    const owner = f[6].padStart(8, '0').toUpperCase();
    if (!isPlayer(f[2]) && isPlayer(owner)) this.owners.set(f[2], owner);
  }

  add(f: LogLine, t: number) {
    if (this.ended) return;
    if (f[0] === '01') {
      if (t > this.matchStart + 30_000) {
        this.end();
        return;
      }
      this.owners.clear();
      this.counting = false;
      this.clear();
    } else if (f[0] === '33') {
      if (f[3] === MATCH_START) {
        this.counting = true;
        this.begin();
      } else if (f[3] === MATCH_END && t > this.matchStart - 20_000) {
        // Not the end of the previous match.
        this.end();
      }
    } else {
      this.learnOwner(f);
      this.line(f, t);
    }
  }

  private end() {
    this.ended = true;
    this.counting = false;
  }
}
