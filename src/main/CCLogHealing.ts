/**
 * Where each player's HP Restored came from, read from the IINACT log. The
 * scoreboard only has the total.
 *
 * The same rules run inside the PvP Tracker Plus plugin (HealingData.cs and
 * CrystallineConflictMatchManager.cs); keep the two in step.
 *
 * Checked against the scoreboard over about 4,800 logged player-matches,
 * 83% of which add up to the game's number exactly:
 *  - A heal counts in full, overheal included, for whoever cast it. A pet's
 *    heals go to its owner.
 *  - Heals that come back to the attacker (Chaotic Spring and the like)
 *    count for the attacker.
 *  - The 3,000 a Sacred Claim hit gives back counts for the player who was
 *    claimed, not for the Paladin or the attacker.
 *  - Sole Survivor's heal counts for nobody.
 *  - Ordinary heal-over-time ticks arrive as one number per player with no
 *    source, so each tick is split between the heal-over-time statuses on
 *    that player, by what each usually does.
 *
 * The effective part leaves out overheal. Every heal is followed by a result
 * line (37) with the HP it left the player on: below max HP means none of it
 * was wasted, otherwise it filled whatever was missing just before. Heals
 * with no result line use the HP on the heal's own line.
 *
 * Healing reduced is what Sole Survivor, Biolytic and Clawed Muse took off
 * the heals that landed on their targets, for whoever applied them. Each
 * takes 15% and they multiply (a 16,000 Recuperate lands for 13,600 under
 * one, 11,560 under two). Over a few hundred logged matches:
 *  - Only heals with a set potency are cut. Heals that come from damage
 *    dealt or a share of max HP (Bloodcoil, the Elixir, Sacred Claim, Sole
 *    Survivor's own heal) are not, so only actions seen being cut count.
 *  - A heal over time keeps the reductions its target had when it was
 *    applied, whatever the target has when it ticks.
 */

/** PvP Recuperate. */
export const RECUPERATE = 0x740f;
/** Standard-issue Elixir. */
export const ELIXIR = 0x717f;
/** What every job has, which the scoreboard option can leave out. */
const COMMON = new Set([RECUPERATE, ELIXIR]);

const SACRED_CLAIM = 3025;
const SACRED_CLAIM_HEAL = 3000;
const SOLE_SURVIVOR = 1306;

/** Statuses that cut the healing their holder receives, 15% each. */
const HEALING_DOWN = new Set([
  SOLE_SURVIVOR,
  3090, // Biolytic
  4111, // Clawed Muse
]);
const HEALING_DOWN_AMOUNT = 0.15;

/** What a heal that landed for this much lost to that many reductions. */
export const healingReduced = (amount: number, reductions: number) =>
  reductions <= 0
    ? 0
    : amount * ((1 / (1 - HEALING_DOWN_AMOUNT)) ** reductions - 1);

/** Heals the reductions were seen to cut. */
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

/** Statuses that heal on a tick of their own and are cut the same way. */
const OWN_TICKS = new Set([
  4296, // Catharsis of Corundum
  3111, // Haimatinon
  3104, // Macrocosmos
  2604, // Kardia
  3230, // Everlasting Flight
]);

/**
 * Statuses that heal on the shared tick, and what one tick usually restores.
 * The amount only matters when a player has two at once.
 */
export const HOT_TICKS: Readonly<Record<number, number>> = {
  2038: 4000, // Temperance
  3099: 3000, // Diurnal Benefic
  2862: 6000, // Crest of Time Returned
  3037: 5000, // Salted Earth
  3230: 4000, // Everlasting Flight
  3189: 5000, // Meisui
  3752: 5000, // Oasal Balm (the Red Sands oasis, nobody's heal)
  3753: 7500, // Oasal Balm
};

/** Names for statuses that tick without ever being announced in the log. */
const STATUS_NAMES: Readonly<Record<number, string>> = {
  2604: 'Kardia',
};

const START = '40000001';
const END = '40000002';
/** A tick can land just after the status that caused it is gone. */
const GRACE_MS = 1500;

const isPlayer = (id: string | undefined) =>
  Boolean(id && id.length === 8 && id.startsWith('10'));

/** A 21/22 effect's amount. */
const amountOf = (value: string): number => {
  const v = value.padStart(8, '0');
  if (v[4] === '4') {
    const a = parseInt(v.slice(0, 2), 16);
    const b = parseInt(v.slice(2, 4), 16);
    const d = parseInt(v.slice(6, 8), 16);
    return (d << 16) | (a << 8) | ((b - d) & 0xff);
  }
  return parseInt(v.slice(0, 4), 16);
};

export type HealingStat = {
  total: number;
  /** Action or status name -> HP restored. */
  by: Record<string, number>;
  /** Of `total`, what Recuperate and Standard-issue Elixir restored. */
  recuperate: number;
  /** The names in `by` that are Recuperate and the Elixir. */
  recuperateNames: string[];
  /** Action or status name -> HP restored without the overheal. */
  effectiveBy: Record<string, number>;
  /** Status name -> healing on others this player's reductions took away. */
  reducedBy: Record<string, number>;
};

/** A healing reduction on a player. */
type Reduction = { src: string; status: number; until: number };

/** One target's share of an action, waiting for its result line. */
type Pending = {
  hp: number;
  maxHp: number;
  heals: { id: string; label: string; amount: number }[];
};

type StatusOn = { src: string; until: number };

export default class HealTracker {
  private names = new Map<string, string>();

  /** Pet id -> the player it belongs to. */
  private owners = new Map<string, string>();

  private statuses = new Map<string, Map<number, StatusOn>>();

  private statusNames = new Map<number, string>();

  private healing = new Map<string, HealingStat>();

  /** Last HP seen per player, and heals whose result is still to come. */
  private hp = new Map<string, number>();

  private pending = new Map<string, Pending[]>();

  /** The last damage tick per player; it lands just before a heal tick. */
  private dots = new Map<string, { t: number; amount: number }>();

  /** Healing reductions on each player. */
  private down = new Map<string, Map<number, Reduction>>();

  /** `target|status` -> the reductions a heal over time was applied under. */
  private applied = new Map<string, Reduction[]>();

  private counting = false;

  private ended = false;

  constructor(private matchStart: number) {}

  private statOf(id: string): HealingStat | undefined {
    const player = this.owners.get(id) ?? id;
    if (!isPlayer(player)) return undefined;
    const name = this.names.get(player);
    if (!name) return undefined;
    let stat = this.healing.get(name);
    if (!stat) {
      stat = {
        total: 0,
        by: {},
        recuperate: 0,
        recuperateNames: [],
        effectiveBy: {},
        reducedBy: {},
      };
      this.healing.set(name, stat);
    }
    return stat;
  }

  private credit(id: string, label: string, amount: number, recup = false) {
    if (!this.counting || this.ended || amount <= 0) return;
    const stat = this.statOf(id);
    if (!stat) return;
    stat.total += amount;
    stat.by[label] = (stat.by[label] ?? 0) + amount;
    if (recup) {
      stat.recuperate += amount;
      if (!stat.recuperateNames.includes(label)) {
        stat.recuperateNames.push(label);
      }
    }
  }

  private creditEffective(id: string, label: string, amount: number) {
    if (amount <= 0) return;
    const stat = this.statOf(id);
    if (stat) stat.effectiveBy[label] = (stat.effectiveBy[label] ?? 0) + amount;
  }

  private reductionsOn(id: string, t: number): Reduction[] {
    const on = this.down.get(id);
    if (!on) return [];
    return [...on.values()].filter((r) => r.until >= t);
  }

  /** The reductions a heal over time on this player was applied under. */
  private reductionsFor(id: string, status: number, t: number): Reduction[] {
    return this.applied.get(`${id}|${status}`) ?? this.reductionsOn(id, t);
  }

  private creditReduced(amount: number, reductions: Reduction[]) {
    if (!this.counting || this.ended || amount <= 0 || !reductions.length) {
      return;
    }
    const share = healingReduced(amount, reductions.length) / reductions.length;
    reductions.forEach((r) => {
      const stat = this.statOf(r.src);
      if (!stat) return;
      const label = this.statusName(r.status);
      stat.reducedBy[label] = (stat.reducedBy[label] ?? 0) + share;
    });
  }

  /** Shares out the HP that was missing between the heals that filled it. */
  private settle(p: Pending, missing: number) {
    const sum = p.heals.reduce((s, h) => s + h.amount, 0);
    const part = Math.min(1, Math.max(0, missing) / sum);
    p.heals.forEach((h) =>
      this.creditEffective(h.id, h.label, h.amount * part),
    );
  }

  private static missingOnLine(p: Pending) {
    return p.hp > 0 ? p.maxHp - p.hp : 0;
  }

  /** A 37 line: where an action left the player's HP. */
  private result(f: string[]) {
    const id = f[2];
    if (!isPlayer(id) || !f[5]) return;
    const hp = Number(f[5]);
    if (!Number.isFinite(hp)) return;
    const key = `${parseInt(f[4], 16)}|${id}`;
    const queue = this.pending.get(key);
    const p = queue?.shift();
    if (p) {
      if (queue?.length === 0) this.pending.delete(key);
      const maxHp = Number(f[6]) || p.maxHp;
      if (hp <= 0) this.settle(p, 0);
      else if (hp < maxHp) this.settle(p, Infinity);
      else this.settle(p, maxHp - (this.hp.get(id) ?? p.hp));
    }
    this.hp.set(id, hp);
  }

  private statusName(status: number) {
    return (
      this.statusNames.get(status) ?? STATUS_NAMES[status] ?? `Status ${status}`
    );
  }

  private action(f: string[], t: number) {
    const src = f[2];
    const tgt = f[6];
    if (isPlayer(src)) this.names.set(src, f[3]);
    if (isPlayer(tgt)) this.names.set(tgt, f[7]);
    const action = parseInt(f[4], 16);
    const heals = new Map<string, Pending>();
    for (let i = 8; i < 24; i += 2) {
      const flags = f[i];
      if (!flags || flags === '0') continue;
      if ((parseInt(flags, 16) & 0xff) !== 4) continue;
      const value = (f[i + 1] ?? '').padStart(8, '0');
      const amount = amountOf(value);
      if (!Number.isFinite(amount)) continue;
      // The heal went to the caster rather than the target.
      const reflected = (parseInt(value[4], 16) & 0x8) !== 0;
      const healed = reflected ? src : tgt;
      const add = (id: string, label: string) => {
        if (!this.counting || amount <= 0 || !isPlayer(healed)) return;
        const hp = Number(f[reflected ? 34 : 24]);
        const maxHp = Number(f[reflected ? 35 : 25]);
        if (!maxHp) return;
        const p = heals.get(healed) ?? { hp, maxHp, heals: [] };
        p.heals.push({ id, label, amount });
        heals.set(healed, p);
      };
      if (reflected && amount === SACRED_CLAIM_HEAL) {
        const claim = this.statuses.get(tgt)?.get(SACRED_CLAIM);
        if (claim && claim.until >= t) {
          this.credit(tgt, this.statusName(SACRED_CLAIM), amount);
          add(tgt, this.statusName(SACRED_CLAIM));
          continue;
        }
      }
      const label = f[5] || `Action ${action}`;
      this.credit(src, label, amount, COMMON.has(action));
      add(src, label);
      if (REDUCIBLE.has(action) && isPlayer(healed)) {
        this.creditReduced(amount, this.reductionsOn(healed, t));
      }
    }
    heals.forEach((p, id) => {
      const key = `${parseInt(f[44], 16)}|${id}`;
      const queue = this.pending.get(key);
      if (queue) queue.push(p);
      else this.pending.set(key, [p]);
    });
  }

  private tick(f: string[], t: number) {
    if (f[4] === 'DoT') {
      this.dots.set(f[2], { t, amount: parseInt(f[6], 16) || 0 });
      return;
    }
    if (f[4] !== 'HoT') return;
    if (isPlayer(f[2])) this.names.set(f[2], f[3]);
    if (isPlayer(f[17]) && f[18]) this.names.set(f[17], f[18]);
    const amount = parseInt(f[6], 16);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const hp = Number(f[7]);
    const dot = this.dots.get(f[2]);
    const missing =
      hp > 0 ? Number(f[8]) - hp + (dot?.t === t ? dot.amount : 0) : 0;
    const part = Math.min(1, Math.max(0, missing) / amount);
    const credit = (id: string, label: string, share: number) => {
      this.credit(id, label, share);
      if (this.counting) this.creditEffective(id, label, share * part);
    };
    const status = parseInt(f[5], 16);
    if (status) {
      // A tick of its own, with its source.
      if (status !== SOLE_SURVIVOR) {
        credit(f[17], this.statusName(status), amount);
      }
      if (OWN_TICKS.has(status)) {
        this.creditReduced(amount, this.reductionsFor(f[2], status, t));
      }
      return;
    }
    const on = this.statuses.get(f[2]);
    if (!on) return;
    const active: [number, StatusOn][] = [];
    let weight = 0;
    on.forEach((s, id) => {
      const usual = HOT_TICKS[id];
      if (!usual || s.until < t) return;
      active.push([id, s]);
      weight += usual;
    });
    active.forEach(([id, s]) => {
      const share = (amount * HOT_TICKS[id]) / weight;
      credit(s.src, this.statusName(id), share);
      this.creditReduced(share, this.reductionsFor(f[2], id, t));
    });
  }

  add(f: string[], t: number) {
    if (this.ended) return;
    switch (f[0]) {
      case '01':
        if (t <= this.matchStart + 30_000) {
          this.names.clear();
          this.owners.clear();
          this.statuses.clear();
          this.healing.clear();
          this.hp.clear();
          this.pending.clear();
          this.down.clear();
          this.applied.clear();
          this.counting = false;
        } else {
          this.ended = true;
        }
        break;
      case '33':
        if (f[3] === START) {
          this.healing.clear();
          this.pending.clear();
          this.counting = true;
        } else if (f[3] === END && t > this.matchStart - 20_000) {
          // (An end before our start is the previous match finishing.)
          this.ended = true;
        }
        break;
      case '03': {
        const owner = (f[6] ?? '').padStart(8, '0').toUpperCase();
        if (!isPlayer(f[2]) && isPlayer(owner)) this.owners.set(f[2], owner);
        else if (isPlayer(f[2])) this.names.set(f[2], f[3]);
        break;
      }
      case '21':
      case '22':
        if (f.length >= 24) this.action(f, t);
        break;
      case '24':
        if (f.length >= 18) this.tick(f, t);
        break;
      case '25':
        this.statuses.delete(f[2]);
        this.down.delete(f[2]);
        this.hp.set(f[2], 0);
        break;
      case '37':
        this.result(f);
        break;
      case '39':
        if (isPlayer(f[2]) && f[4]) this.hp.set(f[2], Number(f[4]));
        break;
      case '26': {
        const status = parseInt(f[2], 16);
        if (!status || !isPlayer(f[7])) break;
        if (isPlayer(f[5])) this.names.set(f[5], f[6]);
        this.names.set(f[7], f[8]);
        this.statusNames.set(status, f[3]);
        if (HEALING_DOWN.has(status)) {
          const on = this.down.get(f[7]) ?? new Map<number, Reduction>();
          const secs = Number(f[4]);
          on.set(status, {
            src: f[5],
            status,
            until: secs > 0 && secs < 3600 ? t + secs * 1000 : Infinity,
          });
          this.down.set(f[7], on);
        }
        if (HOT_TICKS[status] || OWN_TICKS.has(status)) {
          this.applied.set(`${f[7]}|${status}`, this.reductionsOn(f[7], t));
        }
        if (!HOT_TICKS[status] && status !== SACRED_CLAIM) break;
        let m = this.statuses.get(f[7]);
        if (!m) {
          m = new Map();
          this.statuses.set(f[7], m);
        }
        const dur = Number(f[4]);
        m.set(status, {
          src: f[5],
          // In case the line saying it wore off is missing.
          until: dur > 0 && dur < 3600 ? t + dur * 1000 + GRACE_MS : Infinity,
        });
        break;
      }
      case '30': {
        const status = parseInt(f[2], 16);
        const reduction = this.down.get(f[7])?.get(status);
        if (reduction && reduction.src === f[5]) {
          this.down.get(f[7])?.delete(status);
        }
        const on = this.statuses.get(f[7])?.get(status);
        // A status re-granted by someone else is not removed by the old one.
        if (on && on.src === f[5]) on.until = Math.min(on.until, t + GRACE_MS);
        break;
      }
      default:
    }
  }

  /** Healing by character name. */
  healed(): Record<string, HealingStat> {
    // Anything still waiting never got a result line.
    this.pending.forEach((queue) =>
      queue.forEach((p) => this.settle(p, HealTracker.missingOnLine(p))),
    );
    this.pending.clear();
    const rounded = (from: Record<string, number>) => {
      const to: Record<string, number> = {};
      Object.entries(from).forEach(([k, v]) => {
        if (v >= 1) to[k] = Math.round(v);
      });
      return to;
    };
    const out: Record<string, HealingStat> = {};
    this.healing.forEach((s, name) => {
      const reducedBy = rounded(s.reducedBy);
      if (s.total < 1 && !Object.keys(reducedBy).length) return;
      out[name] = {
        total: Math.round(s.total),
        by: rounded(s.by),
        effectiveBy: rounded(s.effectiveBy),
        reducedBy,
        recuperate: Math.round(s.recuperate),
        recuperateNames: s.recuperateNames,
      };
    });
    return out;
  }
}
