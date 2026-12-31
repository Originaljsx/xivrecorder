/** Shared by everything that works out a CC match from the IINACT log. */

import type { LogLine } from 'parsing/logLine';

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
export const effectsOf = (f: LogLine, at = 8): Effect[] => {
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
      reflected: (parseInt(value.charAt(4), 16) & 0x8) !== 0,
    });
  }
  return out;
};

/** Lines 26 and 30. */
export const statusOf = (f: LogLine) => ({
  status: parseInt(f[2], 16) || 0,
  name: f[3],
  secs: Number(f[4]) || 0,
  src: f[5],
  srcName: f[6],
  tgt: f[7],
  tgtName: f[8],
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
  protected names = new Map<string, string>();

  /** Pet or turret id -> owner. */
  private owners = new Map<string, string>();

  protected statusNames = new Map<number, string>();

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

  protected statusName(status: number) {
    return this.statusNames.get(status) ?? `Status ${status}`;
  }

  private name(id: string, name: string) {
    if (isPlayer(id) && name) this.names.set(id, name);
  }

  private learnNames(f: LogLine) {
    switch (f[0]) {
      case '03': {
        const owner = f[6].padStart(8, '0').toUpperCase();
        if (!isPlayer(f[2]) && isPlayer(owner)) this.owners.set(f[2], owner);
        this.name(f[2], f[3]);
        break;
      }
      case '21':
      case '22':
        this.name(f[2], f[3]);
        this.name(f[6], f[7]);
        break;
      case '24':
        this.name(f[2], f[3]);
        this.name(f[17], f[18]);
        break;
      case '26':
        this.name(f[5], f[6]);
        this.name(f[7], f[8]);
        this.statusNames.set(parseInt(f[2], 16), f[3]);
        break;
      case '37':
      case '38':
        this.name(f[2], f[3]);
        break;
      default:
    }
  }

  add(f: LogLine, t: number) {
    if (this.ended) return;
    if (f[0] === '01') {
      if (t > this.matchStart + 30_000) {
        this.end();
        return;
      }
      this.names.clear();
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
      this.learnNames(f);
      this.line(f, t);
    }
  }

  private end() {
    this.ended = true;
    this.counting = false;
  }
}
