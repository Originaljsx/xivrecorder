/**
 * Shield (barrier) accounting for a Crystalline Conflict match, from the
 * IINACT network log. PvpStats has nothing on shields, and the game's own
 * scoreboard counts neither the shields a player hands out nor the damage
 * they soak.
 *
 * What the log gives us:
 *  - Lines 37 and 38 carry each combatant's current shield as a whole
 *    percentage of max HP. A rise is a shield going up; a drop reported
 *    with a damaging action's result is damage absorbed from that action.
 *  - Damage numbers on action lines are what got *through* the shield, so
 *    absorbed damage can only be read from the shield level.
 *  - Line 26 says which barrier status went up on whom, and who cast it.
 *    That is who a rise is credited to. (Barriers are known from the game's
 *    status descriptions, see shieldStatuses.ts.)
 *  - A barrier that restores itself when broken (Sage's Haima) never shows
 *    a drop: the level is the same before and after. Its status being
 *    granted again with no cast behind it is what gives that away.
 *
 * The level is truncated to a whole percent, which is corrected for on
 * average, so a single shield can be off by up to half a percent of the
 * shielded player's max HP (roughly 300 HP) while totals stay unbiased.
 */
import { CCLogShieldStat } from './types';
import SHIELD_STATUSES, { SHIELD_PRIORITY } from './shieldStatuses';

const RANK = new Map(SHIELD_PRIORITY.map((id, i) => [id, i]));
const rank = (status?: number) =>
  (status !== undefined ? RANK.get(status) : undefined) ?? RANK.size;

const START = '40000001';
const END = '40000002';
/** How far apart a shield status line and its level change can be. */
const LINK_MS = 1500;
/** How long an unexplained rise waits for its status line. */
const WAIT_MS = 800;
/** How long a hit may wait for its result line before we stop expecting it. */
const HIT_MS = 3000;
/**
 * Barriers that put themselves back up when broken, for as long as their
 * companion status has stacks: Sage's Haima (PvP). Only for these does the
 * status being granted again mean "it was just broken"; for any other
 * barrier (Eukrasian Diagnosis, say, which no action line announces) a new
 * grant is simply a fresh cast.
 */
const SELF_RESTORING: ReadonlySet<number> = new Set([0xc26]);
/**
 * Action -> the barrier its user gives up by using it. Tempera Grassa takes
 * Tempera Coat off the Pictomancer and shares a smaller barrier with the
 * party instead; what was left of the Coat is not absorbed damage.
 */
const REPLACES: ReadonlyMap<number, number> = new Map([[0x992c, 0x1012]]);
/** How recent a cast must be to explain a status being granted. */
const CAST_MS = 2500;
/** A status that goes this close to its end ran out. */
const EXPIRY_MS = 750;

type Action = {
  src: string;
  name: string;
  /** Targets this action damaged. */
  hit: Set<string>;
  /** Combatant id -> statuses this action put on them. */
  statuses: Map<string, Set<number>>;
};

type Pool = {
  giver: string;
  label: string;
  /** Barrier status, when known. */
  status?: number;
  /** Shield left, in percent of the owner's max HP. */
  pct: number;
  /** Its size when last applied in full. */
  size: number;
  t: number;
  /** When its status runs out by itself. */
  ends?: number;
  removedAt?: number;
  /** It ran out, so what was left of it absorbed nothing. */
  expired?: boolean;
};

type Gain = {
  t: number;
  ends: number;
  status: number;
  src: string;
  name: string;
  used: boolean;
};

type Take = { pool: Pool; pct: number };

type Actor = {
  id: string;
  name: string;
  maxHp: number;
  shield: number;
  pools: Pool[];
  /** Sequence id -> time of damaging hits whose result line is still due. */
  hits: Map<string, number>;
  /** Barrier statuses recently granted. */
  gains: Gain[];
  /** Status id -> the last action seen putting it on them. */
  casts: Map<number, { t: number; src: string; action: string; seq: string }>;
  /** A rise with no status line yet; `from` is the fallback credit. */
  rise?: { t: number; pct: number; from?: { src: string; name: string } };
  /** A drop seen on a status line while a hit's result was still due. */
  drop?: { t: number; pct: number };
  /** A rise we already accounted for, expected on the next level report. */
  unseen?: { t: number; pct: number };
  /** A barrier they just swapped for another one. */
  replaced?: { t: number; status: number };
  /** What the last absorb took from which shields, in case that was wrong. */
  takes?: { t: number; list: Take[] };
  /** The last damage over time tick on them, and whose it was. */
  lastDot: number;
  lastDotFrom?: string;
};

const isPlayer = (id: string | undefined) =>
  Boolean(id && id.length === 8 && id.startsWith('10'));

const newStat = (): CCLogShieldStat => ({
  given: 0,
  effective: 0,
  absorbed: 0,
  blocked: 0,
  by: {},
});

export default class ShieldTracker {
  private actors = new Map<string, Actor>();

  private actions = new Map<string, Action>();

  /** Pet or turret id -> the player it belongs to. */
  private owners = new Map<string, string>();

  private stats = new Map<string, CCLogShieldStat>();

  private castsSeen = new Set<string>();

  private counting = true;

  private ended = false;

  private now = 0;

  /** Told of every bit of damage a shield soaked: owner id, HP, time. */
  public onAbsorbed?: (owner: string, hp: number, t: number) => void;

  /** HP of shield seen going up / absorbed in total, for checking coverage. */
  public totals = { up: 0, upCredited: 0, absorbed: 0, absorbedCredited: 0 };

  constructor(private matchStart: number) {}

  private actor(id: string, name?: string): Actor {
    let a = this.actors.get(id);
    if (!a) {
      a = {
        id,
        name: name ?? '',
        maxHp: 0,
        shield: 0,
        pools: [],
        hits: new Map(),
        gains: [],
        casts: new Map(),
        lastDot: -Infinity,
      };
      this.actors.set(id, a);
    }
    if (name && !a.name) a.name = name;
    return a;
  }

  private stat(id: string): CCLogShieldStat | undefined {
    const name = this.actors.get(id)?.name;
    if (!name || !this.counting || this.ended) return undefined;
    let s = this.stats.get(name);
    if (!s) {
      s = newStat();
      this.stats.set(name, s);
    }
    return s;
  }

  private static hp(a: Actor, pct: number) {
    return (pct * a.maxHp) / 100;
  }

  /** Record `pct` of shield going onto `owner` in `pool`. */
  private give(owner: Actor, pool: Pool, pct: number) {
    /* eslint-disable no-param-reassign */
    pool.pct += pct;
    pool.size = Math.max(pool.size, pool.pct);
    pool.removedAt = undefined;
    pool.expired = undefined;
    /* eslint-enable no-param-reassign */
    const amount = ShieldTracker.hp(owner, pct);
    if (this.counting && !this.ended) {
      this.totals.up += amount;
      if (pool.giver) this.totals.upCredited += amount;
    }
    const s = pool.giver ? this.stat(pool.giver) : undefined;
    if (!s) return;
    s.given += amount;
    if (!pool.label) return;
    const by = s.by[pool.label] ?? [0, 0, 0];
    by[0] += amount;
    s.by[pool.label] = by;
  }

  private newPool(
    owner: Actor,
    giver: string,
    label: string,
    status?: number,
  ): Pool {
    const pool: Pool = { giver, label, status, pct: 0, size: 0, t: this.now };
    owner.pools.push(pool);
    return pool;
  }

  /** Credit (or take back, with a negative `pct`) absorbed damage. */
  private credit(owner: Actor, pool: Pool, pct: number) {
    const amount = ShieldTracker.hp(owner, pct);
    const s = pool.giver ? this.stat(pool.giver) : undefined;
    if (!s) return;
    this.totals.absorbedCredited += amount;
    s.effective += amount;
    if (!pool.label) return;
    const by = s.by[pool.label] ?? [0, 0, 0];
    by[1] += amount;
    s.by[pool.label] = by;
  }

  /**
   * Take `pct` out of the owner's shields: those whose status just went
   * away first (they were used up), then by the game's priority order.
   */
  private static consume(owner: Actor, pct: number, t: number): Take[] {
    const gone = (p: Pool) =>
      p.removedAt !== undefined && Math.abs(t - p.removedAt) < LINK_MS;
    const order = [
      ...owner.pools.filter(gone),
      ...owner.pools
        .filter((p) => !gone(p))
        .sort((x, y) => rank(x.status) - rank(y.status) || x.t - y.t),
    ];
    const takes: Take[] = [];
    let left = pct;
    for (const p of order) {
      if (left <= 0.001) break;
      const use = Math.min(p.pct, left);
      if (use <= 0) continue;
      p.pct -= use;
      left -= use;
      takes.push({ pool: p, pct: use });
    }
    return takes;
  }

  private static prune(owner: Actor) {
    // eslint-disable-next-line no-param-reassign
    owner.pools = owner.pools.filter(
      (p) => p.pct > 0.01 || (p.status !== undefined && !p.removedAt),
    );
  }

  /** Take a fall of `pct` out of the shields that ran out; returns the rest. */
  private static runOut(owner: Actor, pct: number) {
    let left = pct;
    owner.pools.forEach((p) => {
      if (!p.expired || p.pct <= 0) return;
      const use = Math.min(p.pct, left);
      // eslint-disable-next-line no-param-reassign
      p.pct -= use;
      left -= use;
    });
    return left;
  }

  /** `pct` of the owner's shield absorbed damage, from `attacker` if known. */
  private absorbed(owner: Actor, pct: number, t: number, attacker?: string) {
    const total = ShieldTracker.hp(owner, pct);
    this.onAbsorbed?.(owner.id, total, t);
    const mine = this.stat(owner.id);
    if (mine) {
      mine.absorbed += total;
      this.totals.absorbed += total;
    }
    const theirs = attacker ? this.stat(attacker) : undefined;
    if (theirs) theirs.blocked += total;
    const list = ShieldTracker.consume(owner, pct, t);
    list.forEach((x) => this.credit(owner, x.pool, x.pct));
    // eslint-disable-next-line no-param-reassign
    owner.takes = { t, list };
  }

  /** Settle anything that has waited long enough for more information. */
  private settle(a: Actor, t: number, force = false) {
    /* eslint-disable no-param-reassign */
    if (a.rise && (force || t - a.rise.t > WAIT_MS)) {
      const { from, pct } = a.rise;
      this.give(a, this.newPool(a, from?.src ?? '', from?.name ?? ''), pct);
      a.rise = undefined;
    }
    if (a.drop && (force || t - a.drop.t > HIT_MS)) {
      // No hit claimed it: the shield ran out or was replaced.
      ShieldTracker.consume(a, a.drop.pct, a.drop.t);
      a.drop = undefined;
    }
    if (a.unseen && t - a.unseen.t > LINK_MS) a.unseen = undefined;
    a.hits.forEach((at, seq) => {
      if (t - at > HIT_MS) a.hits.delete(seq);
    });
    a.gains = a.gains.filter((g) => t - g.t <= LINK_MS * 2);
    /* eslint-enable no-param-reassign */
  }

  /** One use of a shield ability, however many players it shielded. */
  private countCast(giver: string, label: string, seq: string) {
    const key = `${giver}|${label}|${seq}`;
    if (this.castsSeen.has(key)) return;
    this.castsSeen.add(key);
    const s = giver ? this.stat(giver) : undefined;
    if (!s) return;
    const by = s.by[label] ?? [0, 0, 0];
    by[2] = (by[2] ?? 0) + 1;
    s.by[label] = by;
  }

  private poolFor(a: Actor, g: Gain): Pool {
    const cast = a.casts.get(g.status);
    const label = cast && g.t - cast.t <= CAST_MS ? cast.action : undefined;
    if (cast && label) this.countCast(g.src, label, cast.seq);
    const known = a.pools.find(
      (p) => p.status === g.status && p.giver === g.src,
    );
    if (known) {
      if (label) known.label = label;
      known.ends = g.ends;
      return known;
    }
    const pool = this.newPool(a, g.src, label ?? g.name, g.status);
    pool.ends = g.ends;
    return pool;
  }

  private level(id: string, name: string, f: string[], seq?: string) {
    const a = this.actor(id, name);
    const t = this.now;
    const maxHp = Number(f[6]);
    if (maxHp > 0) a.maxHp = maxHp;
    this.settle(a, t);
    const act = seq ? this.actions.get(seq) : undefined;
    const hitMe = Boolean(act?.hit.has(id));
    if (seq) a.hits.delete(seq);

    if (hitMe && a.drop) {
      // The status line showed the shield gone before this hit's result did.
      this.absorbed(a, a.drop.pct, t, act!.src);
      a.drop = undefined;
    }
    if (f[9] === '' || f[9] === undefined) return;
    const raw = Number(f[9]);
    if (!Number.isFinite(raw)) return;
    // The game truncates the percentage (a 16,000 shield on 60,000 max HP
    // reads 26, not 27), so a non-zero reading is on average half a percent
    // short. Without this every shield would be undercounted.
    const now = raw > 0 ? raw + 0.5 : 0;
    let delta = now - a.shield;
    a.shield = now;
    if (delta === 0) return;

    if (delta > 0) {
      if (a.unseen) {
        const use = Math.min(delta, a.unseen.pct);
        delta -= use;
        a.unseen.pct -= use;
        if (a.unseen.pct <= 0) a.unseen = undefined;
        if (delta <= 0) return;
      }
      const g = [...a.gains]
        .reverse()
        .find((x) => !x.used && Math.abs(t - x.t) <= LINK_MS);
      if (g) {
        g.used = true;
        this.give(a, this.poolFor(a, g), delta);
      } else if (a.rise) {
        a.rise.pct += delta;
      } else {
        // Not a known barrier status (yet): fall back on the action whose
        // result this is, if it put any status on them.
        const from =
          act && act.statuses.get(id)?.size
            ? { src: act.src, name: act.name }
            : undefined;
        a.rise = { t, pct: delta, from };
      }
      return;
    }

    let lost = -delta;
    if (a.replaced && t - a.replaced.t <= LINK_MS) {
      // Given up, not absorbed.
      const { status } = a.replaced;
      a.replaced = undefined;
      a.pools.forEach((p) => {
        if (p.status !== status || p.pct <= 0) return;
        const use = Math.min(p.pct, lost);
        /* eslint-disable no-param-reassign */
        p.pct -= use;
        lost -= use;
        // Whatever is left of it is rounding.
        if (p.pct < 1) p.pct = 0;
        /* eslint-enable no-param-reassign */
      });
      if (lost <= 0.001) {
        ShieldTracker.prune(a);
        return;
      }
    }
    lost = ShieldTracker.runOut(a, lost);
    if (lost <= 0.01) {
      ShieldTracker.prune(a);
      return;
    }
    if (hitMe) {
      this.absorbed(a, lost, t, act!.src);
    } else if (t - a.lastDot <= WAIT_MS) {
      this.absorbed(a, lost, t, a.lastDotFrom);
    } else if (a.hits.size > 0) {
      if (a.drop) a.drop.pct += lost;
      else a.drop = { t, pct: lost };
    } else {
      ShieldTracker.consume(a, lost, t);
    }
    ShieldTracker.prune(a);
  }

  private gained(f: string[], t: number) {
    const status = parseInt(f[2], 16) || 0;
    if (!SHIELD_STATUSES.has(status) || !isPlayer(f[7])) return;
    const a = this.actor(f[7], f[8]);
    this.settle(a, t);
    let src = this.owners.get(f[5]) ?? f[5];
    if (!isPlayer(src)) src = '';
    else this.actor(src, isPlayer(f[5]) ? f[6] : undefined);
    const ends = t + (Number(f[4]) || 0) * 1000;
    const g: Gain = { t, ends, status, src, name: f[3] ?? '', used: false };
    a.gains.push(g);

    const pool = a.pools.find((p) => p.status === status && p.giver === src);
    if (pool) pool.ends = ends;
    const cast = a.casts.get(status);
    const fromCast = Boolean(cast && t - cast.t <= CAST_MS);
    if (
      SELF_RESTORING.has(status) &&
      pool &&
      pool.pct > 0.01 &&
      !pool.removedAt &&
      !fromCast
    ) {
      // Granted again with nothing casting it: the barrier was broken and
      // restored itself between two level reports.
      const old = pool.pct;
      const hit = [...a.hits.keys()].pop();
      const attacker = hit ? this.actions.get(hit)?.src : undefined;
      const total = ShieldTracker.hp(a, old);
      this.onAbsorbed?.(a.id, total, t);
      const mine = this.stat(a.id);
      if (mine) {
        mine.absorbed += total;
        this.totals.absorbed += total;
      }
      const theirs = attacker ? this.stat(attacker) : undefined;
      if (theirs) theirs.blocked += total;
      this.credit(a, pool, old);
      pool.pct = 0;
      const { size } = pool;
      this.give(a, pool, size);
      g.used = true;
      let expect = size - old;
      if (a.rise && expect > 0) {
        const use = Math.min(a.rise.pct, expect);
        a.rise.pct -= use;
        expect -= use;
        if (a.rise.pct <= 0) a.rise = undefined;
      }
      if (expect > 0) a.unseen = { t, pct: expect };
      return;
    }
    // No action line announced it (it rode along with another action), so
    // each grant counts as one use.
    if (!fromCast && !SELF_RESTORING.has(status)) {
      this.countCast(src, g.name, `${f[7]}@${t}`);
    }
    if (a.rise && t - a.rise.t <= WAIT_MS) {
      g.used = true;
      this.give(a, this.poolFor(a, g), a.rise.pct);
      a.rise = undefined;
    }
  }

  private removed(f: string[], t: number) {
    const status = parseInt(f[2], 16) || 0;
    if (!SHIELD_STATUSES.has(status) || !isPlayer(f[7])) return;
    const a = this.actors.get(f[7]);
    if (!a) return;
    const pool = a.pools.find((p) => p.status === status && !p.removedAt);
    if (!pool) return;
    pool.removedAt = t;
    if (pool.ends !== undefined && t >= pool.ends - EXPIRY_MS) {
      pool.expired = true;
      if (a.drop && t - a.drop.t <= WAIT_MS) {
        a.drop.pct = ShieldTracker.runOut(a, a.drop.pct);
        if (a.drop.pct <= 0.01) a.drop = undefined;
      }
      return;
    }
    // If the absorb just before this was taken from other shields, it was
    // really this one that got used up: move the credit over.
    if (pool.pct > 0.01 && a.takes && t - a.takes.t <= WAIT_MS) {
      a.takes.list.forEach((take) => {
        if (take.pool === pool || pool.pct <= 0.01) return;
        const shift = Math.min(take.pct, pool.pct);
        /* eslint-disable no-param-reassign */
        take.pool.pct += shift;
        take.pct -= shift;
        /* eslint-enable no-param-reassign */
        pool.pct -= shift;
        this.credit(a, take.pool, -shift);
        this.credit(a, pool, shift);
      });
    }
  }

  add(f: string[], t: number) {
    // Once the match is over nothing later (such as the next match starting
    // inside the read window) may touch its totals.
    if (this.ended) return;
    this.now = t;
    switch (f[0]) {
      case '01':
        if (t <= this.matchStart + 30_000) {
          this.actors.clear();
          this.actions.clear();
          this.owners.clear();
          this.stats.clear();
          this.counting = true;
          this.ended = false;
        } else {
          this.ended = true;
        }
        break;
      case '33':
        if (f[3] === START) {
          // Shields put up while waiting at the gates do not count.
          this.stats.clear();
          this.castsSeen.clear();
          this.totals = {
            up: 0,
            upCredited: 0,
            absorbed: 0,
            absorbedCredited: 0,
          };
          this.counting = true;
        } else if (f[3] === END && t > this.matchStart - 20_000) {
          // (An end before our start is the previous match finishing.)
          this.ended = true;
        }
        break;
      case '03': {
        const owner = (f[6] ?? '').padStart(8, '0').toUpperCase();
        if (!isPlayer(f[2]) && isPlayer(owner)) this.owners.set(f[2], owner);
        else if (isPlayer(f[2])) this.actor(f[2], f[3]);
        break;
      }
      case '21':
      case '22': {
        if (f.length < 46) break;
        // A pet's or turret's shields belong to its owner.
        const src = this.owners.get(f[2]) ?? f[2];
        const tgt = f[6];
        if (isPlayer(f[2])) this.actor(src, f[3]);
        if (isPlayer(tgt)) {
          const a = this.actor(tgt, f[7]);
          const maxHp = Number(f[25]);
          if (maxHp > 0) a.maxHp = maxHp;
        }
        const swapped = REPLACES.get(parseInt(f[4], 16));
        if (swapped !== undefined && isPlayer(f[2])) {
          this.actor(f[2], f[3]).replaced = { t, status: swapped };
        }
        const seq = f[44];
        let act = this.actions.get(seq);
        if (!act) {
          act = { src, name: f[5] ?? '', hit: new Set(), statuses: new Map() };
          if (this.actions.size > 400) {
            const first = this.actions.keys().next().value;
            if (first !== undefined) this.actions.delete(first);
          }
          this.actions.set(seq, act);
        }
        for (let i = 8; i < 24; i += 2) {
          const flags = f[i];
          if (!flags || flags === '0') continue;
          const type = parseInt(flags, 16) & 0xff;
          if (type === 3 || type === 5 || type === 6) {
            if (isPlayer(tgt)) {
              act.hit.add(tgt);
              this.actors.get(tgt)!.hits.set(seq, t);
            }
          } else if (type === 0x0e || type === 0x0f) {
            const who = type === 0x0e ? tgt : f[2];
            const status = parseInt(
              (f[i + 1] ?? '').padStart(8, '0').slice(0, 4),
              16,
            );
            if (!isPlayer(who) || !status) continue;
            if (!act.statuses.has(who)) act.statuses.set(who, new Set());
            act.statuses.get(who)!.add(status);
            this.actor(who).casts.set(status, {
              t,
              src,
              action: act.name,
              seq,
            });
          }
        }
        break;
      }
      case '24':
        if (isPlayer(f[2]) && f[4] === 'DoT') {
          const a = this.actor(f[2], f[3]);
          a.lastDot = t;
          a.lastDotFrom = this.owners.get(f[17]) ?? f[17];
        }
        break;
      case '26':
        this.gained(f, t);
        break;
      case '30':
        this.removed(f, t);
        break;
      case '37':
        if (isPlayer(f[2])) this.level(f[2], f[3], f, f[4]);
        break;
      case '38':
        if (isPlayer(f[2])) this.level(f[2], f[3], f);
        break;
      default:
    }
  }

  /** Per character name; empty if nobody had a shield. */
  result(): Record<string, CCLogShieldStat> {
    this.actors.forEach((a) => this.settle(a, this.now, true));
    const out: Record<string, CCLogShieldStat> = {};
    this.stats.forEach((s, name) => {
      if (s.given < 1 && s.absorbed < 1 && s.blocked < 1) return;
      const by: CCLogShieldStat['by'] = {};
      Object.entries(s.by).forEach(([action, [given, effective, casts]]) => {
        by[action] = [Math.round(given), Math.round(effective), casts ?? 0];
      });
      out[name] = {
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
