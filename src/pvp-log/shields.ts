/**
 * Tracks shields given and absorbed in a CC match. The scoreboard
 * doesn't have this.
 *
 * - Lines 37 and 38 have each combatant's shield in whole percent of max HP.
 * An increase is a new shield, a decrease on a damaging action's result is
 * absorbed damage.
 * - Damage on action lines is after shields.
 * - Line 26 has the status and its caster, who gets the credit.
 * - Haima restores itself when broken, so the percentage doesn't change. It's
 *   detected by the status being granted again without a cast.
 *
 * The percentage is truncated, so a single shield can be off by ~0.5% of max HP
 * (~300 HP).
 */
import type { LogLine } from './line';
import {
  MatchTracker,
  STATUS_SOURCE,
  STATUS_TARGET,
  effectsOf,
  getOrAdd,
  isDamage,
  isPlayer,
  statusOf,
} from './tracker';
import { SHIELD_PRIORITY, SHIELD_STATUSES } from './shieldStatuses';

const RANK = new Map(SHIELD_PRIORITY.map((id, i) => [id, i]));
const rank = (status = 0) => RANK.get(status) ?? RANK.size;

/** Max time between the status line and the percentage changing. */
const LINK_MS = 1500;
/** How long an increase waits for its status line. */
const WAIT_MS = 800;
/** How long a hit waits for its result line. */
const HIT_MS = 3000;
/** A new grant without a cast means it broke. For others it's a fresh cast. */
const HAIMA = 3110;
/** Swaps out Tempera Coat, which shouldn't count as absorbed. */
const TEMPERA_GRASSA = 39212;
const TEMPERA_COAT_STATUS = 4114;
/** Max time between a cast and its status. */
const CAST_MS = 2500;
/** Shields with less than this left are treated as expired. */
const EXPIRY_MS = 750;
/** Percentages below this are rounding errors. */
const NOTHING = 0.01;

export type ShieldStat = {
  /** To anyone, including themselves. */
  given: number;
  /** Part of `given` that absorbed damage. */
  effective: number;
  /** By shields from anyone. */
  absorbed: number;
  /** Damage dealt that was absorbed by enemy shields. */
  blocked: number;
  /** Status ID -> [given, effective, times cast]. */
  by: Record<number, [number, number, number]>;
};

type Action = {
  src: string;
  hit: Set<string>;
  /** Players who got a status from it. */
  statused: Set<string>;
};

/** `status` is missing if it isn't a known shield. */
type Credit = { giver: string; status?: number };

type Pool = Credit & {
  /** Remaining, in percent of max HP. */
  pct: number;
  /** Size when last applied. */
  size: number;
  t: number;
  /** Expiry time. */
  ends: number;
  removedAt?: number;
  /** Expired, so the rest wasn't absorbed. */
  expired?: boolean;
};

type Gain = {
  t: number;
  ends: number;
  status: number;
  src: string;
  used: boolean;
};

type Take = { pool: Pool; pct: number };

type Actor = {
  id: string;
  maxHp: number;
  shield: number;
  pools: Pool[];
  /** Sequence id -> time, for hits without a result line yet. */
  hits: Map<string, number>;
  gains: Gain[];
  /** Status id -> last action that applied it. */
  casts: Map<number, { t: number; seq: string }>;
  /** Increase without a status line yet. `from` is the fallback caster. */
  rise?: { t: number; pct: number; from: Credit };
  /** Decrease seen while a hit's result was still pending. */
  drop?: { t: number; pct: number };
  /** Increase already counted, expected in the next percentage. */
  unseen?: { t: number; pct: number };
  /** When they last swapped out Tempera Coat. */
  replacedAt: number;
  /** Shields the last absorb was taken from, so it can be corrected. */
  takes?: { t: number; list: Take[] };
  dot: { t: number; from?: string };
};

const newStat = (): ShieldStat => ({
  given: 0,
  effective: 0,
  absorbed: 0,
  blocked: 0,
  by: {},
});

/** Takes up to `pct` from the shields in order. */
const drain = (pools: Pool[], pct: number) => {
  const takes: Take[] = [];
  let left = pct;
  pools.forEach((pool) => {
    const use = Math.min(pool.pct, left);
    if (use <= 0) return;
    pool.pct -= use;
    left -= use;
    takes.push({ pool, pct: use });
  });
  return { takes, left };
};

/** Uses up shields whose status just ended first, then by priority. */
const consume = (owner: Actor, pct: number, t: number) => {
  const gone = (p: Pool) =>
    p.removedAt !== undefined && Math.abs(t - p.removedAt) < LINK_MS;
  const order = [
    ...owner.pools.filter(gone),
    ...owner.pools
      .filter((p) => !gone(p))
      .sort((x, y) => rank(x.status) - rank(y.status) || x.t - y.t),
  ];
  return drain(order, pct).takes;
};

/** Takes `pct` from expired shields and returns the rest. */
const runOut = (owner: Actor, pct: number) =>
  drain(
    owner.pools.filter((p) => p.expired),
    pct,
  ).left;

const BY = { given: 0, effective: 1, casts: 2 } as const;

export class ShieldTracker extends MatchTracker {
  /** Counts even if the log starts after the gates open. */
  protected override counting = true;

  private actors = new Map<string, Actor>();

  private actions = new Map<string, Action>();

  private stats = new Map<string, ShieldStat>();

  private castsSeen = new Set<string>();

  private now = 0;

  /** Called for all absorbed damage: owner id, HP, time. */
  public onAbsorbed?: (owner: string, hp: number, t: number) => void;

  protected clear() {
    this.actors.clear();
    this.actions.clear();
    this.stats.clear();
    this.counting = true;
  }

  protected begin() {
    this.stats.clear();
    this.castsSeen.clear();
  }

  private actor(id: string): Actor {
    return getOrAdd(this.actors, id, () => ({
      id,
      maxHp: 0,
      shield: 0,
      pools: [],
      hits: new Map(),
      gains: [],
      casts: new Map(),
      replacedAt: -Infinity,
      dot: { t: -Infinity },
    }));
  }

  private stat(id = ''): ShieldStat | undefined {
    const player = this.playerOf(id);
    if (!player || !this.counting) return undefined;
    return getOrAdd(this.stats, player, newStat);
  }

  private tally({ giver, status }: Credit, what: keyof typeof BY, n: number) {
    const s = this.stat(giver);
    if (!s) return;
    if (what !== 'casts') s[what] += n;
    if (status) (s.by[status] ??= [0, 0, 0])[BY[what]] += n;
  }

  private give(owner: Actor, pool: Pool, pct: number) {
    pool.pct += pct;
    pool.size = Math.max(pool.size, pool.pct);
    pool.removedAt = undefined;
    pool.expired = undefined;
    this.tally(pool, 'given', (pct * owner.maxHp) / 100);
  }

  /** Negative `pct` takes credit back. */
  private credit(owner: Actor, pool: Pool, pct: number) {
    this.tally(pool, 'effective', (pct * owner.maxHp) / 100);
  }

  private took(owner: Actor, pct: number, t: number, attacker?: string) {
    const hp = (pct * owner.maxHp) / 100;
    this.onAbsorbed?.(owner.id, hp, t);
    const mine = this.stat(owner.id);
    if (mine) mine.absorbed += hp;
    const theirs = this.stat(attacker);
    if (theirs) theirs.blocked += hp;
  }

  private absorbed(owner: Actor, pct: number, t: number, attacker?: string) {
    this.took(owner, pct, t, attacker);
    const list = consume(owner, pct, t);
    list.forEach((x) => this.credit(owner, x.pool, x.pct));
    owner.takes = { t, list };
  }

  /** Handles anything that has waited long enough. */
  private settle(a: Actor, t: number) {
    if (a.rise && t - a.rise.t > WAIT_MS) {
      const { from, pct } = a.rise;
      this.give(a, this.newPool(a, { ...from, ends: Infinity }), pct);
      a.rise = undefined;
    }
    if (a.drop && t - a.drop.t > HIT_MS) {
      // No hit claimed it, so it expired or was replaced.
      consume(a, a.drop.pct, a.drop.t);
      a.drop = undefined;
    }
    if (a.unseen && t - a.unseen.t > LINK_MS) a.unseen = undefined;
    a.hits.forEach((at, seq) => {
      if (t - at > HIT_MS) a.hits.delete(seq);
    });
    a.gains = a.gains.filter((g) => t - g.t <= LINK_MS * 2);
  }

  /** Counts one use per cast, regardless of targets. */
  private countCast(credit: Credit, seq: string) {
    const key = `${credit.giver}|${credit.status}|${seq}`;
    if (this.castsSeen.has(key)) return;
    this.castsSeen.add(key);
    this.tally(credit, 'casts', 1);
  }

  private newPool(
    owner: Actor,
    from: Pick<Pool, 'giver' | 'status' | 'ends'>,
  ): Pool {
    const pool = { ...from, pct: 0, size: 0, t: this.now };
    owner.pools.push(pool);
    return pool;
  }

  private poolFor(a: Actor, g: Gain): Pool {
    const cast = a.casts.get(g.status);
    const { status, ends } = g;
    if (cast && g.t - cast.t <= CAST_MS) {
      this.countCast({ giver: g.src, status }, cast.seq);
    }
    const known = a.pools.find((p) => p.status === status && p.giver === g.src);
    if (!known) {
      return this.newPool(a, { giver: g.src, status, ends });
    }
    known.ends = ends;
    return known;
  }

  private increased(a: Actor, pct: number, t: number, act?: Action) {
    let rest = pct;
    if (a.unseen) {
      const use = Math.min(rest, a.unseen.pct);
      rest -= use;
      a.unseen.pct -= use;
      if (a.unseen.pct <= 0) a.unseen = undefined;
      if (rest <= 0) return;
    }
    const gain = a.gains.findLast(
      (g) => !g.used && Math.abs(t - g.t) <= LINK_MS,
    );
    if (gain) {
      gain.used = true;
      this.give(a, this.poolFor(a, gain), rest);
    } else if (a.rise) {
      a.rise.pct += rest;
    } else {
      // Not a known shield status. Use the action that applied a status to
      // them, if any.
      const from = act?.statused.has(a.id) ? { giver: act.src } : { giver: '' };
      a.rise = { t, pct: rest, from };
    }
  }

  private decreased(a: Actor, pct: number, t: number, hitBy?: string) {
    let lost = pct;
    if (t - a.replacedAt <= LINK_MS) {
      a.replacedAt = -Infinity;
      const coats = a.pools.filter((p) => p.status === TEMPERA_COAT_STATUS);
      lost = drain(coats, lost).left;
      coats.forEach((p) => {
        // Rounding.
        if (p.pct < 1) p.pct = 0;
      });
    }
    lost = runOut(a, lost);
    if (lost > NOTHING) {
      if (hitBy !== undefined) this.absorbed(a, lost, t, hitBy);
      else if (t - a.dot.t <= WAIT_MS) this.absorbed(a, lost, t, a.dot.from);
      else if (!a.hits.size) consume(a, lost, t);
      else if (a.drop) a.drop.pct += lost;
      else a.drop = { t, pct: lost };
    }
    a.pools = a.pools.filter(
      (p) => p.pct > NOTHING || (p.status !== undefined && !p.removedAt),
    );
  }

  /** Lines 37 and 38. Only 37 has the action it's the result of. */
  private level(f: LogLine, t: number) {
    const a = this.actor(f[2]);
    a.maxHp = Number(f[6]) || a.maxHp;
    this.settle(a, t);
    const seq = f[0] === '37' ? f[4] : '';
    const act = this.actions.get(seq);
    const hitBy = act?.hit.has(a.id) ? act.src : undefined;
    a.hits.delete(seq);
    if (hitBy !== undefined && a.drop) {
      // The status line showed the shield gone before the hit's result did.
      this.absorbed(a, a.drop.pct, t, hitBy);
      a.drop = undefined;
    }
    const raw = f[9] ? Number(f[9]) : NaN;
    if (!Number.isFinite(raw)) return;
    // The percentage is truncated (16,000 of 60,000 HP reads as 26), so it's
    // 0.5 short on average.
    const now = raw > 0 ? raw + 0.5 : 0;
    const change = now - a.shield;
    a.shield = now;
    if (change > 0) this.increased(a, change, t, act);
    if (change < 0) this.decreased(a, -change, t, hitBy);
  }

  private gained(f: LogLine, t: number) {
    const { status, tgt, secs, ...from } = statusOf(f);
    if (!SHIELD_STATUSES.has(status) || !isPlayer(tgt)) return;
    const a = this.actor(tgt);
    this.settle(a, t);
    const owner = this.ownerOf(from.src);
    const src = isPlayer(owner) ? owner : '';
    const ends = t + secs * 1000;
    const g: Gain = { t, ends, status, src, used: false };
    a.gains.push(g);

    const pool = a.pools.find((p) => p.status === status && p.giver === src);
    if (pool) pool.ends = ends;
    const cast = a.casts.get(status);
    const fromCast = cast !== undefined && t - cast.t <= CAST_MS;
    if (status !== HAIMA && !fromCast) {
      // Applied by another action, so count each grant as a use.
      this.countCast({ giver: src, status }, `${tgt}@${t}`);
    }
    if (status === HAIMA && !fromCast && pool && !pool.removedAt) {
      if (pool.pct > NOTHING) {
        this.restored(a, pool, t);
        g.used = true;
        return;
      }
    }
    if (a.rise && t - a.rise.t <= WAIT_MS) {
      g.used = true;
      this.give(a, this.poolFor(a, g), a.rise.pct);
      a.rise = undefined;
    }
  }

  /** Haima broke and came back in full. */
  private restored(a: Actor, pool: Pool, t: number) {
    const { pct, size } = pool;
    const hit = [...a.hits.keys()].at(-1) ?? '';
    this.took(a, pct, t, this.actions.get(hit)?.src);
    this.credit(a, pool, pct);
    pool.pct = 0;
    this.give(a, pool, size);
    let expect = size - pct;
    if (a.rise) {
      const use = Math.min(a.rise.pct, expect);
      a.rise.pct -= use;
      expect -= use;
      if (a.rise.pct <= 0) a.rise = undefined;
    }
    if (expect > 0) a.unseen = { t, pct: expect };
  }

  private removed(f: LogLine, t: number) {
    const { status, tgt } = statusOf(f);
    const a = this.actors.get(tgt);
    const pool = a?.pools.find((p) => p.status === status && !p.removedAt);
    if (!a || !pool) return;
    pool.removedAt = t;
    if (t >= pool.ends - EXPIRY_MS) {
      pool.expired = true;
      if (a.drop && t - a.drop.t <= WAIT_MS) {
        a.drop.pct = runOut(a, a.drop.pct);
        if (a.drop.pct <= NOTHING) a.drop = undefined;
      }
      return;
    }
    // The previous absorb was taken from the wrong shields, so move the credit
    // here.
    if (!a.takes || t - a.takes.t > WAIT_MS) return;
    a.takes.list.forEach((take) => {
      if (take.pool === pool || pool.pct <= NOTHING) return;
      const shift = Math.min(take.pct, pool.pct);
      take.pool.pct += shift;
      take.pct -= shift;
      pool.pct -= shift;
      this.credit(a, take.pool, -shift);
      this.credit(a, pool, shift);
    });
  }

  private action(f: LogLine, t: number) {
    const src = this.ownerOf(f[2]);
    const tgt = f[6];
    const seq = f[44];
    if (isPlayer(tgt)) {
      const a = this.actor(tgt);
      a.maxHp = Number(f[25]) || a.maxHp;
    }
    if (parseInt(f[4], 16) === TEMPERA_GRASSA && isPlayer(f[2])) {
      this.actor(f[2]).replacedAt = t;
    }
    const act = getOrAdd(this.actions, seq, () => ({
      src,
      hit: new Set<string>(),
      statused: new Set<string>(),
    }));
    effectsOf(f).forEach((e) => {
      const who = e.type === STATUS_SOURCE ? f[2] : tgt;
      if (!isPlayer(who)) return;
      if (isDamage(e)) {
        act.hit.add(who);
        this.actor(who).hits.set(seq, t);
      } else if (
        (e.type === STATUS_TARGET || e.type === STATUS_SOURCE) &&
        e.status
      ) {
        act.statused.add(who);
        this.actor(who).casts.set(e.status, { t, seq });
      }
    });
  }

  protected line(f: LogLine, t: number) {
    this.now = t;
    switch (f[0]) {
      case '21':
      case '22':
        if (f[44]) this.action(f, t);
        break;
      case '24':
        if (isPlayer(f[2]) && f[4] === 'DoT') {
          this.actor(f[2]).dot = { t, from: this.ownerOf(f[17]) };
        }
        break;
      case '26':
        this.gained(f, t);
        break;
      case '30':
        this.removed(f, t);
        break;
      case '37':
      case '38':
        if (isPlayer(f[2])) this.level(f, t);
        break;
      default:
    }
  }

  /** By player ID. */
  result(): Record<string, ShieldStat> {
    this.actors.forEach((a) => this.settle(a, Infinity));
    const out: Record<string, ShieldStat> = {};
    this.stats.forEach((s, player) => {
      if (s.given < 1 && s.absorbed < 1 && s.blocked < 1) return;
      const by: ShieldStat['by'] = {};
      Object.entries(s.by).forEach(([status, [given, effective, casts]]) => {
        by[Number(status)] = [Math.round(given), Math.round(effective), casts];
      });
      out[player] = {
        given: Math.round(s.given),
        effective: Math.round(s.effective),
        absorbed: Math.round(s.absorbed),
        blocked: Math.round(s.blocked),
        by,
      };
    });
    return out;
  }
}
