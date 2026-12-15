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
};

type StatusOn = { src: string; until: number };

export default class HealTracker {
  private names = new Map<string, string>();

  /** Pet id -> the player it belongs to. */
  private owners = new Map<string, string>();

  private statuses = new Map<string, Map<number, StatusOn>>();

  private statusNames = new Map<number, string>();

  private healing = new Map<string, HealingStat>();

  private counting = false;

  private ended = false;

  constructor(private matchStart: number) {}

  private credit(id: string, label: string, amount: number, recup = false) {
    if (!this.counting || this.ended || amount <= 0) return;
    const player = this.owners.get(id) ?? id;
    if (!isPlayer(player)) return;
    const name = this.names.get(player);
    if (!name) return;
    let stat = this.healing.get(name);
    if (!stat) {
      stat = { total: 0, by: {}, recuperate: 0, recuperateNames: [] };
      this.healing.set(name, stat);
    }
    stat.total += amount;
    stat.by[label] = (stat.by[label] ?? 0) + amount;
    if (recup) {
      stat.recuperate += amount;
      if (!stat.recuperateNames.includes(label)) {
        stat.recuperateNames.push(label);
      }
    }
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
    for (let i = 8; i < 24; i += 2) {
      const flags = f[i];
      if (!flags || flags === '0') continue;
      if ((parseInt(flags, 16) & 0xff) !== 4) continue;
      const value = (f[i + 1] ?? '').padStart(8, '0');
      const amount = amountOf(value);
      if (!Number.isFinite(amount)) continue;
      // The heal went to the caster rather than the target.
      const reflected = (parseInt(value[4], 16) & 0x8) !== 0;
      if (reflected && amount === SACRED_CLAIM_HEAL) {
        const claim = this.statuses.get(tgt)?.get(SACRED_CLAIM);
        if (claim && claim.until >= t) {
          this.credit(tgt, this.statusName(SACRED_CLAIM), amount);
          continue;
        }
      }
      this.credit(src, f[5] || `Action ${action}`, amount, COMMON.has(action));
    }
  }

  private tick(f: string[], t: number) {
    if (f[4] !== 'HoT') return;
    if (isPlayer(f[2])) this.names.set(f[2], f[3]);
    if (isPlayer(f[17]) && f[18]) this.names.set(f[17], f[18]);
    const amount = parseInt(f[6], 16);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const status = parseInt(f[5], 16);
    if (status) {
      // A tick of its own, with its source.
      if (status !== SOLE_SURVIVOR) {
        this.credit(f[17], this.statusName(status), amount);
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
      this.credit(
        s.src,
        this.statusName(id),
        (amount * HOT_TICKS[id]) / weight,
      );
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
          this.counting = false;
        } else {
          this.ended = true;
        }
        break;
      case '33':
        if (f[3] === START) {
          this.healing.clear();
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
        break;
      case '26': {
        const status = parseInt(f[2], 16);
        if (!status || !isPlayer(f[7])) break;
        if (isPlayer(f[5])) this.names.set(f[5], f[6]);
        this.names.set(f[7], f[8]);
        this.statusNames.set(status, f[3]);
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
    const out: Record<string, HealingStat> = {};
    this.healing.forEach((s, name) => {
      if (s.total < 1) return;
      const by: Record<string, number> = {};
      Object.entries(s.by).forEach(([k, v]) => {
        if (v >= 1) by[k] = Math.round(v);
      });
      out[name] = {
        total: Math.round(s.total),
        by,
        recuperate: Math.round(s.recuperate),
        recuperateNames: s.recuperateNames,
      };
    });
    return out;
  }
}
