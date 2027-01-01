/**
 * Damage over time, split by player.
 *
 * Ticks arrive as one number per target with no source, and without what a
 * barrier absorbed. The scoreboard counts that part too, so a tick is worked
 * out from its potency and the buffs and debuffs when it was applied. The hit
 * that applies it has the last byte of the damage, which makes it exact.
 */
import { NULLIFYING, damageFactor, type Applied } from './actions';
import type { LogLine } from './line';
import {
  STATUS_TARGET,
  effectsOf,
  expiry,
  getOrAdd,
  statusOf,
} from './tracker';

type Dot = {
  potency: number;
  /** Of its source, when it was applied. Used up by it. */
  boostedBy?: number;
};

const BOOST = 1.5;
const RECITATION = 3094;
const ANALYSIS = 3158;

const DOTS: Readonly<Record<number, Dot | undefined>> = {
  2019: { potency: 4000, boostedBy: ANALYSIS }, // Bioblaster
  3038: { potency: 5000 }, // Salt's Bane
  3079: { potency: 3000 }, // Doton Corruption
  3089: { potency: 3000, boostedBy: RECITATION }, // Biolysis
  3108: { potency: 3000 }, // Eukrasian Dosis III
  3120: { potency: 9000 }, // Lype
  3184: { potency: 5000 }, // Goka Mekkyaku
  3218: { potency: 5000 }, // Burns
  3227: { potency: 4500 }, // Slipping
  3231: { potency: 4000 }, // Scarlet Flame
  4112: { potency: 4000 }, // Fanged Muse
  4319: { potency: 4000 }, // Scorch
};
/** Red Sands. It isn't on the scoreboard. */
const HEAT_WAVE = 3754;
const HEAT_WAVE_DAMAGE = 5000;

/** Spreads Biolysis with the damage it has on the target. */
const DEPLOYMENT_TACTICS = 29234;
const BIOLYSIS = 3089;

/** For a missing "wears off" line. */
const GRACE_MS = 1500;
/** The boost can be gone just before the hit is logged. */
const BOOST_GRACE_MS = 200;
const LANDING_MS = 3000;
const MIN_SHARE = 0.49;

type StatusOn = Applied & { until: number };

/** Shared by everyone it was spread to. */
type Hit = {
  /** Of one tick, before barriers. */
  damage: number;
  /** Last byte of it. */
  low?: number;
};

/** The nearest number that ends in that byte. */
const snap = (damage: number, low: number) =>
  low + 256 * Math.max(0, Math.round((damage - low) / 256));

type Application = {
  /** Player, pet or turret. */
  src: string;
  status: number;
  until: number;
  hit: Hit;
};

type Tick = {
  target: string;
  amount: number;
  t: number;
  dots: Application[];
};

export type DotHit = { src: string; target: string; amount: number };

export class DotTracker {
  /** By entity and status ID. */
  private statuses = new Map<string, Map<number, StatusOn>>();

  /** By target and `status|source`. */
  private dots = new Map<string, Map<string, Application>>();

  /** By `status|source|target`. */
  private landing = new Map<string, { t: number; hit: Hit }>();

  /** By source, the Biolysis they're spreading. */
  private spreading = new Map<string, Hit | undefined>();

  private ticks: Tick[] = [];

  clear() {
    this.statuses.clear();
    this.dots.clear();
    this.begin();
  }

  begin() {
    this.ticks = [];
  }

  private on(id: string, t: number) {
    return [...(this.statuses.get(id) ?? [])].filter(([, s]) => s.until >= t);
  }

  /** Of one tick, if it's applied now. */
  private damageOf(status: number, src: string, tgt: string, t: number) {
    const dot = DOTS[status];
    if (!dot) return 0;
    const boost = this.statuses.get(src)?.get(dot.boostedBy ?? 0);
    const isBoosted = boost && boost.until + BOOST_GRACE_MS >= t;
    return (
      dot.potency *
      (isBoosted ? BOOST : 1) *
      damageFactor(src, tgt, this.on(tgt, t), this.on(src, t))
    );
  }

  /** The hit decides the damage, and the status comes a moment later. */
  hit(f: LogLine, t: number) {
    const [src, tgt] = [f[2], f[6]];
    const isSpread = parseInt(f[4], 16) === DEPLOYMENT_TACTICS;
    // The first one has it already.
    if (isSpread && Number(f[45]) === 0) {
      const from = `${BIOLYSIS}|${src}`;
      this.spreading.set(
        src,
        this.dots.get(tgt)?.get(from)?.hit ??
          this.landing.get(`${from}|${tgt}`)?.hit,
      );
    }
    for (const { type, status, low } of effectsOf(f)) {
      if (type !== STATUS_TARGET || !DOTS[status]) continue;
      const spread = isSpread ? this.spreading.get(src) : undefined;
      const damage = snap(this.damageOf(status, src, tgt, t), low);
      const hit = spread?.low === low ? spread : { damage, low };
      this.landing.set(`${status}|${src}|${tgt}`, { t, hit });
    }
  }

  gained(f: LogLine, t: number) {
    const { status, src, tgt, secs, stacks } = statusOf(f);
    if (DOTS[status]) {
      const key = `${status}|${src}|${tgt}`;
      const landed = this.landing.get(key);
      this.landing.delete(key);
      const hit =
        landed && t - landed.t < LANDING_MS
          ? landed.hit
          : { damage: this.damageOf(status, src, tgt, t) };
      getOrAdd(this.dots, tgt, () => new Map<string, Application>()).set(
        `${status}|${src}`,
        {
          src,
          status,
          until: expiry(t, secs, GRACE_MS),
          hit,
        },
      );
    }
    getOrAdd(this.statuses, tgt, () => new Map<number, StatusOn>()).set(
      status,
      { src, stacks, until: expiry(t, secs) },
    );
  }

  lost(f: LogLine, t: number) {
    const { status, src, tgt } = statusOf(f);
    const on = this.statuses.get(tgt)?.get(status);
    // Someone else may have re-applied it since.
    if (on?.src === src) on.until = Math.min(on.until, t - 1);
    this.dots.get(tgt)?.delete(`${status}|${src}`);
  }

  died(id: string) {
    this.dots.delete(id);
  }

  /** Whoever has a DoT on the target. */
  tick(target: string, amount: number, t: number) {
    const on = this.on(target, t).map(([status]) => status);
    if (!amount && NULLIFYING.some((status) => on.includes(status))) return [];
    const heat = on.includes(HEAT_WAVE) ? HEAT_WAVE_DAMAGE : 0;
    const dots = [...(this.dots.get(target)?.values() ?? [])].filter(
      (dot) => dot.until >= t,
    );
    this.ticks.push({ target, amount: Math.max(0, amount - heat), t, dots });
    return dots.map((dot) => dot.src);
  }

  /** Corrects the damage where the ticks say something else. */
  private settle() {
    const seen = new Map<Hit, number[]>();
    this.ticks.forEach(({ amount, dots: [dot, ...others] }) => {
      if (dot && !others.length) getOrAdd(seen, dot.hit, () => []).push(amount);
    });
    seen.forEach((amounts, hit) => {
      if (hit.low !== undefined) {
        const exact = amounts.filter((n) => n && (n & 0xff) === hit.low);
        if (exact.length) hit.damage = Math.max(...exact);
        return;
      }
      const most = Math.max(hit.damage, ...amounts);
      const repeated = amounts.filter((n, i) => amounts.indexOf(n) !== i);
      // Lower ones are from a barrier that takes the same off each tick.
      const usual = Math.max(0, ...repeated);
      hit.damage = usual > most * MIN_SHARE ? usual : most;
    });
  }

  hits(): DotHit[] {
    this.settle();
    return this.ticks.flatMap(({ target, dots }) =>
      dots.map(({ src, hit }) => ({
        src,
        target,
        amount: Math.floor(hit.damage),
      })),
    );
  }
}
