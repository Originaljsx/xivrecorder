/**
 * Splits HP Restored by source, using the log.
 * Keep in sync with HealingData.cs in PvP Tracker Plus.
 *
 * Rules, checked against ~4,800 player-matches (83% match the scoreboard
 * exactly):
 * - Heals count in full for the caster, including overheal. Pet heals go to the
 *   owner.
 * - Heals that return to the attacker (Chaotic Spring etc.) count for the
 *   attacker.
 * - Sacred Claim's 3,000 counts for the claimed player.
 * - Sole Survivor's heal isn't counted for anyone.
 * - HoT ticks arrive as one number per player with no source, so they're split
 *   between the player's HoTs by their usual amount.
 *
 * Overheal is worked out from the HP on the result line (37), or on the heal's
 * own line if there is none.
 *
 * Healing reductions (Sole Survivor, Biolytic, Clawed Muse) are 15% each and
 * multiply.
 * Only heals with a potency are reduced, not ones based on damage dealt or max
 * HP.
 * HoTs snapshot the reductions when applied.
 */

import { LandingTracker } from './landing';
import type { LogLine } from './line';
import {
  Amounts,
  HEAL,
  MatchTracker,
  addTo,
  effectsOf,
  expiry,
  getOrAdd,
  isPlayer,
  rounded,
  statusOf,
  sumOf,
} from './tracker';

export const RECUPERATE = 0x740f;
export const ELIXIR = 0x717f;
/** Every job has these. */
const COMMON = [RECUPERATE, ELIXIR];

/** Added to the ID of heals that come from a status. */
export const STATUS_HEAL = 1_000_000;
const healLabel = (status: number) => String(status + STATUS_HEAL);

const SACRED_CLAIM = 3025;
const SACRED_CLAIM_HEAL = 3000;
const SOLE_SURVIVOR = 1306;

/** 15% each */
const HEALING_DOWN = new Set([
  SOLE_SURVIVOR,
  3090, // Biolytic
  4111, // Clawed Muse
]);
const HEALING_DOWN_AMOUNT = 0.15;

/** Heals affected by the reductions above. */
const REDUCIBLE = new Set([
  RECUPERATE,
  29224, // Cure II
  29225, // Cure III
  29232, // Adloquium
  29243, // Aspected Benefic
  29247,
  41504, // Lady of Crowns
  29429, // Curing Waltz
  41501, // Accession
  43255, // Haelan
  29508, // Meisui
  41495, // Prefulgence
  41498, // Southern Cross
  39198, // Holy in White
  39217, // Star Prism
  29062, // Holy Spirit
  42194, // Confiteor
  29071, // Blade of Faith
  29072, // Blade of Truth
  29073, // Blade of Valor
  41454, // Tendo Setsugekka
  41455, // Tendo Kaeshi Setsugekka
]);

/** These have their own tick and are reduced the same way. */
const OWN_TICKS = new Set([
  4296, // Catharsis of Corundum
  3111, // Haimatinon
  3104, // Macrocosmos
  2604, // Kardia
  3230, // Everlasting Flight
]);

/** Usual heal per tick. Only matters when a player has more than one. */
const HOT_TICKS: Readonly<Record<number, number>> = {
  2038: 4000, // Temperance
  3099: 3000, // Diurnal Benefic
  2862: 6000, // Crest of Time Returned
  3037: 5000, // Salted Earth
  3230: 4000, // Everlasting Flight
  3189: 5000, // Meisui
  3752: 5000, // Oasal Balm (Red Sands oasis), no caster
  3753: 7500, // Oasal Balm
};

/** Ticks can land just after the status is gone. */
const GRACE_MS = 1500;

/** The log has the KO this long after it happened. */
const KO_LINE_MS = 2080;

export type HealingStat = {
  total: number;
  /** Action ID, or status ID + STATUS_HEAL -> HP restored. */
  by: Amounts;
  /** Part of `total` from Recuperate and Standard-issue Elixir. */
  recuperate: number;
  /** Same without overheal. */
  effectiveBy: Amounts;
  /** Status ID -> healing on others prevented by this player. */
  reducedBy: Amounts;
};

type Tallies = Pick<HealingStat, 'by' | 'effectiveBy' | 'reducedBy'>;

type StatusOn = { src: string; status: number; until: number };

/** One target of an action, waiting for its result line. */
type Pending = {
  hp: number;
  maxHp: number;
  heals: { id: string; label: string; amount: number }[];
};

/** `missing` HP is how much of `amount` can count. */
const shareOf = (missing: number, amount: number) =>
  Math.min(1, Math.max(0, missing) / amount);

export class HealTracker extends MatchTracker {
  /** `player|status` */
  private statuses = new Map<string, StatusOn>();

  private down = new Map<string, Map<number, StatusOn>>();

  /** `player|status` -> reductions active when the HoT was applied. */
  private applied = new Map<string, StatusOn[]>();

  private healing = new Map<string, Tallies>();

  private hp = new Map<string, number>();

  private pending = new Map<string, Pending[]>();

  private landing = new LandingTracker(KO_LINE_MS);

  /** The last DoT tick per player. It lands just before the HoT tick. */
  private dots = new Map<string, { t: number; amount: number }>();

  protected clear() {
    this.statuses.clear();
    this.hp.clear();
    this.down.clear();
    this.applied.clear();
    this.landing.clear();
    this.begin();
  }

  protected begin() {
    this.healing.clear();
    this.pending.clear();
  }

  private tally(to: keyof Tallies, id: string, label: string, amount: number) {
    const player = this.playerOf(id);
    if (!player || !amount) return;
    const stat = getOrAdd(this.healing, player, () => ({
      by: {},
      effectiveBy: {},
      reducedBy: {},
    }));
    addTo(stat[to], label, amount);
  }

  private reductionsOn(id: string, t: number) {
    return [...(this.down.get(id)?.values() ?? [])].filter((r) => r.until >= t);
  }

  /** Credits the HP lost to healing reductions. */
  private reduced(amount: number, by: StatusOn[]) {
    const lost = amount * ((1 / (1 - HEALING_DOWN_AMOUNT)) ** by.length - 1);
    by.forEach((r) =>
      this.tally('reducedBy', r.src, String(r.status), lost / by.length),
    );
  }

  /** Splits the missing HP between the heals that filled it. */
  private settle({ heals }: Pending, missing: number) {
    const sum = heals.reduce((total, h) => total + h.amount, 0);
    const share = shareOf(missing, sum);
    heals.forEach((h) =>
      this.tally('effectiveBy', h.id, h.label, h.amount * share),
    );
  }

  /** Line 37: HP after an action. */
  private result(f: LogLine) {
    const id = f[2];
    const hp = Number(f[5]);
    if (!isPlayer(id) || !f[5] || !Number.isFinite(hp)) return;
    const p = this.pending.get(`${parseInt(f[4], 16)}|${id}`)?.shift();
    if (p) {
      const maxHp = Number(f[6]) || p.maxHp;
      if (hp <= 0) this.settle(p, 0);
      else if (hp < maxHp) this.settle(p, Infinity);
      else this.settle(p, maxHp - (this.hp.get(id) ?? p.hp));
    }
    this.hp.set(id, hp);
  }

  private action(f: LogLine, t: number) {
    if (!this.counting) return;
    const [src, tgt] = [f[2], f[6]];
    const action = parseInt(f[4], 16);
    const label = String(action);
    const pending = new Map<string, Pending>();
    effectsOf(f).forEach(({ type, amount, reflected }) => {
      if (type !== HEAL || !amount) return;
      const healed = reflected ? src : tgt;
      const claim = this.statuses.get(`${tgt}|${SACRED_CLAIM}`);
      const claimed =
        reflected &&
        amount === SACRED_CLAIM_HEAL &&
        claim !== undefined &&
        claim.until >= t;
      const heal = claimed
        ? { id: tgt, label: healLabel(SACRED_CLAIM), amount }
        : { id: src, label, amount };
      this.tally('by', heal.id, heal.label, amount);
      this.landing.add(f, t, healed, () =>
        this.tally('by', heal.id, heal.label, -amount),
      );
      if (!isPlayer(healed)) return;
      if (!claimed && REDUCIBLE.has(action)) {
        this.reduced(amount, this.reductionsOn(healed, t));
      }
      const hp = Number(f[reflected ? 34 : 24]);
      const maxHp = Number(f[reflected ? 35 : 25]);
      if (!maxHp) return;
      getOrAdd(pending, healed, () => ({ hp, maxHp, heals: [] })).heals.push(
        heal,
      );
    });
    pending.forEach((p, id) =>
      getOrAdd(
        this.pending,
        `${parseInt(f[44], 16)}|${id}`,
        (): Pending[] => [],
      ).push(p),
    );
  }

  private tick(f: LogLine, t: number) {
    const id = f[2];
    const amount = parseInt(f[6], 16) || 0;
    if (f[4] === 'DoT') this.dots.set(id, { t, amount });
    if (f[4] !== 'HoT' || !amount || !this.counting) return;
    const hp = Number(f[7]);
    const dot = this.dots.get(id);
    const damage = dot?.t === t ? dot.amount : 0;
    const missing = hp > 0 ? Number(f[8]) - hp + damage : 0;
    const effective = shareOf(missing, amount);
    const credit = (src: string, status: number, share: number) => {
      this.tally('by', src, healLabel(status), share);
      this.tally('effectiveBy', src, healLabel(status), share * effective);
    };
    const reductions = (status: number) =>
      this.applied.get(`${id}|${status}`) ?? this.reductionsOn(id, t);

    const own = parseInt(f[5], 16);
    if (own) {
      if (own !== SOLE_SURVIVOR) credit(f[17], own, amount);
      if (OWN_TICKS.has(own)) this.reduced(amount, reductions(own));
      return;
    }
    const active = Object.entries(HOT_TICKS).flatMap(([status, usual]) => {
      const on = this.statuses.get(`${id}|${status}`);
      return on && on.until >= t ? [{ ...on, usual }] : [];
    });
    const weight = active.reduce((sum, on) => sum + on.usual, 0);
    active.forEach(({ src, status, usual }) => {
      const share = (amount * usual) / weight;
      credit(src, status, share);
      this.reduced(share, reductions(status));
    });
  }

  private gained(f: LogLine, t: number) {
    const { status, src, tgt, secs } = statusOf(f);
    if (!isPlayer(tgt)) return;
    const key = `${tgt}|${status}`;
    if (HEALING_DOWN.has(status)) {
      getOrAdd(this.down, tgt, () => new Map<number, StatusOn>()).set(status, {
        src,
        status,
        until: expiry(t, secs),
      });
    }
    if (status in HOT_TICKS || OWN_TICKS.has(status)) {
      this.applied.set(key, this.reductionsOn(tgt, t));
    }
    if (status in HOT_TICKS || status === SACRED_CLAIM) {
      const until = expiry(t, secs, GRACE_MS);
      this.statuses.set(key, { src, status, until });
    }
  }

  private lost(f: LogLine, t: number) {
    const { status, src, tgt } = statusOf(f);
    const down = this.down.get(tgt);
    if (down?.get(status)?.src === src) down.delete(status);
    const on = this.statuses.get(`${tgt}|${status}`);
    // Someone else may have re-applied it since.
    if (on?.src === src) on.until = Math.min(on.until, t + GRACE_MS);
  }

  private died(id: string, t: number) {
    this.landing.died(id, t);
    this.down.delete(id);
    this.hp.set(id, 0);
    this.statuses.forEach((_, key) => {
      if (key.startsWith(`${id}|`)) this.statuses.delete(key);
    });
  }

  protected line(f: LogLine, t: number) {
    switch (f[0]) {
      case '21':
      case '22':
        if (f[44]) this.action(f, t);
        break;
      case '24':
        this.tick(f, t);
        break;
      case '25':
        this.died(f[2], t);
        break;
      case '26':
        this.gained(f, t);
        break;
      case '30':
        this.lost(f, t);
        break;
      case '37':
        this.landing.landed(f);
        this.result(f);
        break;
      case '39':
        if (isPlayer(f[2]) && f[4]) this.hp.set(f[2], Number(f[4]));
        break;
      default:
    }
  }

  /** By player ID. */
  healed(): Record<string, HealingStat> {
    // These never got a result line, so use the HP from their own.
    this.pending.forEach((queue) =>
      queue.forEach((p) => this.settle(p, p.hp > 0 ? p.maxHp - p.hp : 0)),
    );
    this.pending.clear();
    const out: Record<string, HealingStat> = {};
    this.healing.forEach((s, player) => {
      const reducedBy = rounded(s.reducedBy);
      const total = Math.round(sumOf(s.by));
      if (!total && !Object.keys(reducedBy).length) return;
      out[player] = {
        total,
        by: rounded(s.by),
        effectiveBy: rounded(s.effectiveBy),
        reducedBy,
        recuperate: Math.round(
          COMMON.reduce((sum, id) => sum + (s.by[id] ?? 0), 0),
        ),
      };
    });
    return out;
  }
}
