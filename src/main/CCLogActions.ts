/**
 * Mitigation, amplification, defensives and crowd control in a CC match, from
 * the IINACT log.
 * Keep in sync with MitigationData.cs, AmplificationData.cs and
 * KeyActionData.cs in the plugin.
 *
 * Mitigation: the log has the damage after reductions, so unmitigated damage is
 * D / ((1 - r1)(1 - r2)...). The difference is split between the statuses by
 * log weight and credited to whoever applied them. Hits nullified by Mesotes or
 * Hallowed Ground have no damage, so they use the typical amount
 * (typicalDamage.ts).
 *
 * Amplification: the same with D / ((1 + b1)(1 + b2)...), skipping the
 * attacker's own.
 *
 * Values are from the tooltips, checked against logs. DoTs aren't covered.
 */
import { CCLogActions } from './types';
import TYPICAL_DAMAGE from './typicalDamage';

const START = '40000001';
const END = '40000002';

type Mitigation = {
  /** Reduction, per stack if `perStack`. */
  r: number;
  /** Debuff on the attacker. */
  onAttacker?: boolean;
  /** Only between the holder and whoever applied it. */
  sourceOnly?: boolean;
  perStack?: boolean;
};

export const GUARD_STATUS = 3054;
/** After Shield Smite or Chain Stratagem. */
export const GUARD_HALVED = 3673;
/**
 * Anything above this on a guarding player ignored Guard (Enchanted Riposte,
 * Seiton Tenchu etc.).
 */
const GUARD_IGNORED_ABOVE = 1200;

export const MITIGATION: Readonly<Record<number, Mitigation>> = {
  // On the target.
  [GUARD_STATUS]: { r: 0.99 },
  [GUARD_HALVED]: { r: 0.5 },
  2282: { r: 0.08 }, // Embolden
  1452: { r: 0.1 }, // Lady of Crowns
  4320: { r: 0.5 }, // Forte
  1415: { r: 0.1 }, // Protect
  3088: { r: 0.1 }, // Catalyze
  5531: { r: 0.15 }, // Mountain Buster
  3224: { r: 0.25 }, // Radiant Aegis
  3037: { r: 0.2 }, // Salted Earth
  2052: { r: 0.2 }, // Fan Dance
  1240: { r: 0.33 }, // Chiten
  4117: { r: 0.25 }, // Chocobastion
  4295: { r: 0.1 }, // Heart of Corundum
  2178: { r: 0.25 }, // Warden's Grace
  4096: { r: 0.5 }, // Hardened Scales
  4316: { r: 0.2 }, // Wreath of Ice
  3188: { r: 0.15 }, // Shield Oath
  4304: { r: 0.15 }, // Doton
  3210: { r: 0.33 }, // Phalanx
  3162: { r: 0.25 }, // Honing Dance
  3052: { r: 0.25 }, // Relentless Rush
  // On the attacker.
  3106: { r: 0.1, onAttacker: true, perStack: true }, // Celestial Tide
  3179: { r: 0.5, onAttacker: true, sourceOnly: true }, // Horrid Roar
  4333: { r: 0.33, onAttacker: true }, // Lethargy
  3256: { r: 0.1, onAttacker: true }, // Orogeny
  3232: { r: 0.5, onAttacker: true }, // Revelation
  3242: { r: 0.15, onAttacker: true, sourceOnly: true }, // Monomachy
};

type Amplification = {
  /** Extra damage, per stack if `perStack`. */
  b: number;
  /** Buff on the attacker, otherwise debuff on the target. */
  onAttacker?: boolean;
  perStack?: boolean;
};

export const AMPLIFICATION: Readonly<Record<number, Amplification>> = {
  // On the target.
  3053: { b: 0.05, perStack: true }, // Relentless Shrapnel
  3154: { b: 0.2 }, // Chain Saw
  3085: { b: 0.2 }, // Miracle of Nature
  4283: { b: 0.1 }, // Shield Smite
  3029: { b: 0.1 }, // Onslaught
  1406: { b: 0.1 }, // Chain Stratagem
  1451: { b: 0.1 }, // Lord of Crowns
  3113: { b: 0.1 }, // Toxikon
  4303: { b: 0.1 }, // Dokumori
  4111: { b: 0.1 }, // Clawed Muse
  // On the attacker.
  3105: { b: 0.1, onAttacker: true, perStack: true }, // Celestial River
  3145: { b: 0.1, onAttacker: true }, // Heroes' Fantasia (Final Fantasia)
  3139: { b: 0.05, onAttacker: true }, // Frontline March
  4119: { b: 0.1, onAttacker: true }, // Star Prism
  3093: { b: 0.1, onAttacker: true }, // Desperate Measures
  2282: { b: 0.08, onAttacker: true }, // Embolden
  2022: { b: 0.1, onAttacker: true }, // Saber Dance
};

/**
 * Invulnerabilities. Mesotes only works against enemies without Lype, so
 * Hallowed Ground gets the credit if both are up.
 */
export const NULLIFYING: readonly number[] = [
  1302, // Hallowed Ground
  3119, // Mesotes
];

export enum KeyActionKind {
  Defensive = 0,
  /** Stun, silence, deep freeze, transformation, knockback */
  CrowdControl = 1,
  Hinder = 2,
  Guard = 3,
  /** Shield Smite or Chain Stratagem on Guard */
  GuardCrack = 4,
  /** Damage taken debuff on an enemy */
  Vulnerability = 5,
  /** Damage buff on allies. 6 is medicine kits in the plugin. */
  Amplification = 7,
}

/**
 * Damage taken debuffs. Miracle of Nature is left out since it's crowd control,
 * and Relentless Shrapnel since it's from a limit break.
 */
const VULNERABILITIES: ReadonlySet<number> = new Set([
  3154, // Chain Saw
  4283, // Shield Smite
  3029, // Onslaught
  1406, // Chain Stratagem
  1451, // Lord of Crowns
  3113, // Toxikon
  4303, // Dokumori
  4111, // Clawed Muse
]);

/** These halve Guard instead of applying their usual effect. */
const GUARD_CRACK_ACTIONS: ReadonlySet<number> = new Set([
  41430, // Shield Smite
  29716, // Chain Stratagem
]);
/** Max time between the hit and Guard being halved. */
const GUARD_CRACK_MS = 1000;
/**
 * Actions are logged on use and on hit. Only the first has the full animation
 * lock.
 */
const USE_ANIMATION_LOCK = 0.5;

const DEFENSIVES: ReadonlySet<number> = new Set([
  29066, // Guardian
  29067, // Holy Sheltron
  29082, // Bloodwhetting
  29093, // the Blackest Night
  41443, // Heart of Corundum
  29227, // Aquaveil
  29237, // Summon Seraph
  29253, // Macrocosmos
  29482, // Riddle of Earth
  29496, // Horrid Roar
  29512, // Huton
  29514, // Doton
  29508, // Meisui
  29533, // Hissatsu: Chiten
  29536, // Meikyo Shisui
  29552, // Arcane Crest
  39185, // Snake Scales
  29400, // the Warden's Paean
  29428, // Fan Dance
  29429, // Curing Waltz
  41478, // Wreath of Ice
  29670, // Radiant Aegis
  41496, // Forte
  39211, // Tempera Coat
  39212, // Tempera Grassa
]);

/**
 * Hits enemies, but the damage reduction goes to the dancer and their Dance
 * Partner.
 */
const FAN_DANCE = 29428;
const FAN_DANCE_STATUS = 2052;

/** Buff for nearby allies, right after Star Prism hits. */
const STAR_PRISM_ALLIES = 39217;
const STAR_PRISM = 39216;
const SABER_DANCE_STATUS = 2022;
/**
 * Action -> damage buff it gives allies. Celestial River and Final Fantasia are
 * already shown as limit breaks.
 */
const AMPLIFIES: ReadonlyMap<number, number> = new Map([
  [29236, 3093], // Expedient
  [41494, 2282], // Embolden
  [29420, SABER_DANCE_STATUS], // Saber Dance
  [41472, SABER_DANCE_STATUS], // Dance of the Dawn
  [STAR_PRISM_ALLIES, 4119],
]);
/** The Dance Partner gets the status shortly after the hit. */
const SABER_DANCE_MS = 2500;

const GUARD_ACTIONS: ReadonlySet<number> = new Set([29054, 29735, 29056]);

/**
 * Crowd control is detected by status, so new actions don't need to be added
 * here.
 */
const HARD_CONTROL: ReadonlySet<number> = new Set([
  1343, // Stun
  1347, // Silence
  1348, // Sleep
  3219, // Deep Freeze
  3085, // Miracle of Nature
  3023, // Hysteria
  3024, // Seduced
  3021, // Unguarded
]);
const SOFT_CONTROL: ReadonlySet<number> = new Set([
  1344, // Heavy
  1345, // Bind
]);
/** Knockbacks and draw-ins. */
const isDisplacement = (type: number) => type >= 32 && type <= 35;

/** Already on the timeline from PvpStats. */
const LIMIT_BREAKS: ReadonlySet<number> = new Set([
  29069, 29083, 29097, 29130, 29131, 29469, 29230, 41502, 29255, 29266, 29267,
  29485, 29497, 29498, 29499, 29515, 29516, 29537, 29553, 39190, 29401, 29415,
  29432, 29662, 29673, 29675, 29678, 29680, 41498, 39215,
]);

/** Same player and action within this time is one use. */
const MERGE_MS = 1500;

type StatusOn = { src: string; stacks: number; until: number };
type Share = { src: string; status: number; amount: number };

/** `onAttacker` is undefined if unknown. */
export const splitMitigation = (
  damage: number,
  attacker: string,
  target: string,
  onTarget: Iterable<[number, { src: string; stacks: number }]>,
  onAttacker?: Iterable<[number, { src: string; stacks: number }]>,
): Share[] => {
  if (damage <= 0) return [];
  const out: Share[] = [];
  let total = 0;
  const consider = (
    status: number,
    on: { src: string; stacks: number },
    attackerSide: boolean,
    other: string,
  ) => {
    const m = MITIGATION[status];
    if (!m || Boolean(m.onAttacker) !== attackerSide) return;
    if (m.sourceOnly && on.src !== other) return;
    if (status === GUARD_STATUS && damage > GUARD_IGNORED_ABOVE) return;
    const r = Math.min(
      0.99,
      Math.max(0, m.perStack ? m.r * Math.max(1, on.stacks) : m.r),
    );
    if (r <= 0) return;
    const weight = -Math.log(1 - r);
    total += weight;
    out.push({ src: on.src, status, amount: weight });
  };
  for (const [status, on] of onTarget) consider(status, on, false, attacker);
  if (onAttacker) {
    for (const [status, on] of onAttacker) consider(status, on, true, target);
  }
  if (out.length === 0) return out;
  // exp(total) = 1 / product(1 - r)
  const prevented = damage * (Math.exp(total) - 1);
  out.forEach((s) => {
    // eslint-disable-next-line no-param-reassign
    s.amount = (prevented * s.amount) / total;
  });
  return out;
};

/** Skips the attacker's own buffs. */
export const splitAmplification = (
  damage: number,
  attacker: string,
  onTarget: Iterable<[number, { src: string; stacks: number }]>,
  onAttacker?: Iterable<[number, { src: string; stacks: number }]>,
): Share[] => {
  if (damage <= 0) return [];
  const out: Share[] = [];
  let total = 0;
  const consider = (
    status: number,
    on: { src: string; stacks: number },
    attackerSide: boolean,
  ) => {
    const a = AMPLIFICATION[status];
    if (!a || Boolean(a.onAttacker) !== attackerSide) return;
    const b = a.perStack ? a.b * Math.max(1, on.stacks) : a.b;
    if (b <= 0) return;
    const weight = Math.log(1 + b);
    total += weight;
    out.push({ src: on.src, status, amount: weight });
  };
  for (const [status, on] of onTarget) consider(status, on, false);
  if (onAttacker) {
    for (const [status, on] of onAttacker) consider(status, on, true);
  }
  if (out.length === 0) return out;
  // exp(-total) = 1 / product(1 + b)
  const added = damage * (1 - Math.exp(-total));
  return out
    .filter((s) => s.src !== attacker)
    .map((s) => ({ ...s, amount: (added * s.amount) / total }));
};

const isPlayer = (id: string | undefined) =>
  Boolean(id && id.length === 8 && id.startsWith('10'));

const damageOf = (f: string[]): number => {
  let sum = 0;
  for (let i = 8; i < 24; i += 2) {
    const flags = f[i];
    if (!flags || flags === '0') continue;
    const type = parseInt(flags, 16) & 0xff;
    if (type !== 3 && type !== 5 && type !== 6) continue;
    const v = (f[i + 1] ?? '').padStart(8, '0');
    let n: number;
    if (v[4] === '4') {
      const a = parseInt(v.slice(0, 2), 16);
      const b = parseInt(v.slice(2, 4), 16);
      const d = parseInt(v.slice(6, 8), 16);
      n = (d << 16) | (a << 8) | ((b - d) & 0xff);
    } else {
      n = parseInt(v.slice(0, 4), 16);
    }
    if (Number.isFinite(n)) sum += n;
  }
  return sum;
};

/**
 * 'nullified' is 0 damage and flagged as invulnerable. Fully absorbed or
 * guarded hits are neither.
 */
const hitKind = (f: string[]): 'nullified' | 'plain' | undefined => {
  let nullified = false;
  let plain = false;
  let other = false;
  for (let i = 8; i < 24; i += 2) {
    const flags = f[i];
    if (!flags || flags === '0') continue;
    const n = parseInt(flags, 16);
    const type = n & 0xff;
    if (type !== 3 && type !== 5 && type !== 6) continue;
    const marker = (n >> 8) & 0x0f;
    const zero =
      parseInt((f[i + 1] ?? '').padStart(8, '0').slice(0, 4), 16) === 0;
    if (zero && marker === 1) nullified = true;
    else if (!zero && marker === 0) plain = true;
    else other = true;
  }
  if (nullified) return 'nullified';
  return plain && !other ? 'plain' : undefined;
};

type KeyEvent = {
  t: number;
  action: number;
  kind: KeyActionKind;
  actor: string;
  status: number;
  targets: string[];
};

export type MitigationStat = {
  total: number;
  by: Record<string, number>;
  /** Part of `total` from Guard. */
  guard: number;
  guardNames: string[];
};

export type AmplificationStat = {
  total: number;
  /** Status name -> extra damage on other players' hits. */
  by: Record<string, number>;
};

export default class ActionTracker {
  private names = new Map<string, string>();

  /** Pet or turret id -> owner. */
  private owners = new Map<string, string>();

  private statuses = new Map<string, Map<number, StatusOn>>();

  private statusNames = new Map<number, string>();

  private mitigation = new Map<string, MitigationStat>();

  private amplification = new Map<string, AmplificationStat>();

  /** Action -> [damage, hits] this match. Fallback for typicalDamage.ts. */
  private seen = new Map<number, [number, number]>();

  private events: KeyEvent[] = [];

  /** Recent Shield Smites and Chain Stratagems. */
  private crackHits: {
    t: number;
    actor: string;
    action: number;
    tgt: string;
    landed: boolean;
  }[] = [];

  private counting = false;

  private ended = false;

  constructor(private matchStart: number) {}

  private live(id: string, t: number): Map<number, StatusOn> | undefined {
    const m = this.statuses.get(id);
    if (!m) return undefined;
    m.forEach((s, status) => {
      if (s.until < t) m.delete(status);
    });
    return m;
  }

  private credit(shares: Share[]) {
    if (!this.counting || this.ended) return;
    shares.forEach((s) => {
      const name = this.names.get(this.owners.get(s.src) ?? s.src);
      if (!name) return;
      let stat = this.mitigation.get(name);
      if (!stat) {
        stat = { total: 0, by: {}, guard: 0, guardNames: [] };
        this.mitigation.set(name, stat);
      }
      stat.total += s.amount;
      const label = this.statusNames.get(s.status) ?? `Status ${s.status}`;
      stat.by[label] = (stat.by[label] ?? 0) + s.amount;
      if (s.status === GUARD_STATUS || s.status === GUARD_HALVED) {
        stat.guard += s.amount;
      }
    });
  }

  private creditAmplified(shares: Share[]) {
    if (!this.counting || this.ended) return;
    shares.forEach((s) => {
      const name = this.names.get(this.owners.get(s.src) ?? s.src);
      if (!name) return;
      let stat = this.amplification.get(name);
      if (!stat) {
        stat = { total: 0, by: {} };
        this.amplification.set(name, stat);
      }
      stat.total += s.amount;
      const label = this.statusNames.get(s.status) ?? `Status ${s.status}`;
      stat.by[label] = (stat.by[label] ?? 0) + s.amount;
    });
  }

  /** Absorbed damage was mitigated too, but never shows up as a hit. */
  absorbed(owner: string, hp: number, t: number) {
    const on = this.live(owner, t);
    if (!on || on.size === 0) return;
    this.credit(splitMitigation(hp, '', owner, on));
  }

  /** Nullified hits have no damage, so use the typical amount. */
  private nullified(target: string, action: number, t: number) {
    const seen = this.seen.get(action);
    const typical =
      TYPICAL_DAMAGE[action] ?? (seen && seen[1] > 0 ? seen[0] / seen[1] : 0);
    if (typical <= 0) return;
    const on = this.live(target, t);
    if (!on) return;
    const status = NULLIFYING.find((id) => on.has(id));
    if (status === undefined) return;
    this.credit([{ src: on.get(status)!.src, status, amount: typical }]);
  }

  /** Credits the last Shield Smite or Chain Stratagem that landed. */
  private guardCracked(tgt: string, name: string, t: number) {
    if (!this.counting || this.ended) return;
    // The log can repeat active statuses.
    if (this.live(tgt, t)?.has(GUARD_HALVED)) return;
    const hits = this.crackHits.filter(
      (h) => h.tgt === tgt && t - h.t <= GUARD_CRACK_MS,
    );
    if (hits.length === 0) return;
    // Prefer one that landed, others may still be in flight.
    const hit =
      [...hits].reverse().find((h) => h.landed) ?? hits[hits.length - 1];
    this.events.push({
      t,
      action: hit.action,
      kind: KeyActionKind.GuardCrack,
      actor: hit.actor,
      status: GUARD_HALVED,
      targets: [name],
    });
  }

  private action(f: string[], t: number) {
    const src = f[2];
    const tgt = f[6];
    if (isPlayer(src)) this.names.set(src, f[3]);
    if (isPlayer(tgt)) this.names.set(tgt, f[7]);
    const owner = this.owners.get(src);
    const attacker = owner ?? src;

    if (isPlayer(tgt) && tgt !== attacker) {
      const damage = damageOf(f);
      const kind = hitKind(f);
      const id = parseInt(f[4], 16);
      if (kind === 'nullified') {
        this.nullified(tgt, id, t);
      } else if (kind === 'plain' && damage > 0) {
        const s = this.seen.get(id) ?? [0, 0];
        this.seen.set(id, [s[0] + damage, s[1] + 1]);
      }
      if (damage > 0) {
        const onTarget = this.live(tgt, t) ?? new Map<number, StatusOn>();
        // Pets don't have their owner's debuffs.
        const onAttacker = isPlayer(src) ? this.live(src, t) : undefined;
        if (onTarget.size > 0 || (onAttacker?.size ?? 0) > 0) {
          this.credit(
            splitMitigation(damage, attacker, tgt, onTarget, onAttacker),
          );
          this.creditAmplified(
            splitAmplification(damage, attacker, onTarget, onAttacker),
          );
        }
      }
    }

    if (!isPlayer(src) || !this.counting || this.ended) return;
    let action = parseInt(f[4], 16);
    if (!action || LIMIT_BREAKS.has(action)) return;

    let control = 0;
    let vulnerability = 0;
    let displaced = false;
    const other = isPlayer(tgt) && tgt !== src;
    if (other && GUARD_CRACK_ACTIONS.has(action)) {
      this.crackHits = this.crackHits.filter((h) => t - h.t <= GUARD_CRACK_MS);
      this.crackHits.push({
        t,
        actor: f[3],
        action,
        tgt,
        landed: Number(f[52]) < USE_ANIMATION_LOCK,
      });
    }
    if (other) {
      for (let i = 8; i < 24; i += 2) {
        const flags = f[i];
        if (!flags || flags === '0') continue;
        const type = parseInt(flags, 16) & 0xff;
        if (type === 0x0e) {
          const status = parseInt(
            (f[i + 1] ?? '').padStart(8, '0').slice(0, 4),
            16,
          );
          if (
            HARD_CONTROL.has(status) ||
            (control === 0 && SOFT_CONTROL.has(status))
          ) {
            control = status;
          } else if (vulnerability === 0 && VULNERABILITIES.has(status)) {
            vulnerability = status;
          }
        } else if (isDisplacement(type)) {
          displaced = true;
        }
      }
    }

    let kind: KeyActionKind;
    let landed = false;
    const amplifies = AMPLIFIES.get(action);
    if (amplifies !== undefined) {
      kind = KeyActionKind.Amplification;
      control = amplifies;
      landed = other && amplifies !== SABER_DANCE_STATUS;
      if (action === STAR_PRISM_ALLIES) action = STAR_PRISM;
    } else if (DEFENSIVES.has(action)) {
      kind = KeyActionKind.Defensive;
      control = 0;
      landed = other;
    } else if (GUARD_ACTIONS.has(action)) {
      kind = KeyActionKind.Guard;
      control = 0;
    } else if (!other || (control === 0 && !displaced && vulnerability === 0)) {
      return;
    } else {
      landed = true;
      if (displaced || HARD_CONTROL.has(control)) {
        kind = KeyActionKind.CrowdControl;
      } else if (control !== 0) {
        kind = KeyActionKind.Hinder;
      } else {
        kind = KeyActionKind.Vulnerability;
        control = vulnerability;
      }
    }

    const actor = f[3];
    let ev: KeyEvent | undefined;
    for (let i = this.events.length - 1; i >= 0; i--) {
      const e = this.events[i];
      if (t - e.t > MERGE_MS) break;
      if (e.action === action && e.actor === actor) {
        ev = e;
        break;
      }
    }
    if (!ev) {
      ev = { t, action, kind, actor, status: control, targets: [] };
      this.events.push(ev);
    } else {
      const wasVulnerability = ev.kind === KeyActionKind.Vulnerability;
      if (kind < ev.kind) ev.kind = kind;
      if (kind === KeyActionKind.Vulnerability) {
        // Only use the debuff's status if there's nothing else.
        if (wasVulnerability && ev.status === 0) ev.status = control;
      } else if (
        HARD_CONTROL.has(control) ||
        ev.status === 0 ||
        (wasVulnerability && control !== 0)
      ) {
        ev.status = control;
      }
    }
    const { targets } = ev;
    const on = (name?: string) => {
      if (name && !targets.includes(name)) targets.push(name);
    };
    if (action === FAN_DANCE) {
      this.statuses.forEach((_, id) => {
        if (id === src) return;
        if (this.live(id, t)?.get(FAN_DANCE_STATUS)?.src === src) {
          on(this.names.get(id));
        }
      });
    } else if (landed) on(f[7]);
  }

  private saberDanced(actor: string, partner: string, t: number) {
    const ev = [...this.events]
      .reverse()
      .find(
        (e) =>
          e.actor === actor &&
          e.kind === KeyActionKind.Amplification &&
          e.status === SABER_DANCE_STATUS &&
          t - e.t <= SABER_DANCE_MS,
      );
    if (ev && !ev.targets.includes(partner)) ev.targets.push(partner);
  }

  add(f: string[], t: number) {
    if (this.ended) return;
    switch (f[0]) {
      case '01':
        if (t <= this.matchStart + 30_000) {
          this.names.clear();
          this.owners.clear();
          this.statuses.clear();
          this.mitigation.clear();
          this.amplification.clear();
          this.seen.clear();
          this.events = [];
          this.counting = false;
        } else {
          this.ended = true;
        }
        break;
      case '33':
        if (f[3] === START) {
          this.mitigation.clear();
          this.amplification.clear();
          this.events = [];
          this.counting = true;
        } else if (f[3] === END && t > this.matchStart - 20_000) {
          // Ignore the end of the previous match.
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
      case '25':
        this.statuses.delete(f[2]);
        break;
      case '26': {
        const status = parseInt(f[2], 16);
        if (!status || !isPlayer(f[7])) break;
        if (isPlayer(f[5])) this.names.set(f[5], f[6]);
        this.names.set(f[7], f[8]);
        if (
          !MITIGATION[status] &&
          !AMPLIFICATION[status] &&
          !NULLIFYING.includes(status)
        ) {
          break;
        }
        this.statusNames.set(status, f[3]);
        if (status === GUARD_HALVED) this.guardCracked(f[7], f[8], t);
        if (status === SABER_DANCE_STATUS && f[5] !== f[7]) {
          this.saberDanced(f[6], f[8], t);
        }
        let m = this.statuses.get(f[7]);
        if (!m) {
          m = new Map();
          this.statuses.set(f[7], m);
        }
        const dur = Number(f[4]);
        m.set(status, {
          src: f[5],
          stacks: parseInt(f[9], 16) || 0,
          // Fallback if the "wears off" line is missing.
          until: dur > 0 && dur < 3600 ? t + dur * 1000 + 1500 : Infinity,
        });
        break;
      }
      case '30': {
        const status = parseInt(f[2], 16);
        const on = this.statuses.get(f[7])?.get(status);
        // Someone else has re-applied it since.
        if (on && on.src === f[5]) this.statuses.get(f[7])!.delete(status);
        break;
      }
      default:
    }
  }

  /** By character name. */
  mitigated(): Record<string, MitigationStat> {
    const out: Record<string, MitigationStat> = {};
    const guardNames = [
      ...new Set(
        [GUARD_STATUS, GUARD_HALVED].map(
          (id) => this.statusNames.get(id) ?? `Status ${id}`,
        ),
      ),
    ];
    this.mitigation.forEach((s, name) => {
      if (s.total < 1) return;
      const by: Record<string, number> = {};
      Object.entries(s.by).forEach(([k, v]) => {
        if (v >= 1) by[k] = Math.round(v);
      });
      out[name] = {
        total: Math.round(s.total),
        by,
        guard: Math.round(s.guard),
        guardNames: guardNames.filter((n) => n in by),
      };
    });
    return out;
  }

  /** By character name. */
  amplified(): Record<string, AmplificationStat> {
    const out: Record<string, AmplificationStat> = {};
    this.amplification.forEach((s, name) => {
      if (s.total < 1) return;
      const by: Record<string, number> = {};
      Object.entries(s.by).forEach(([k, v]) => {
        if (v >= 1) by[k] = Math.round(v);
      });
      out[name] = { total: Math.round(s.total), by };
    });
    return out;
  }

  actions(): CCLogActions {
    const names: string[] = [];
    const index = (name: string) => {
      let i = names.indexOf(name);
      if (i < 0) i = names.push(name) - 1;
      return i;
    };
    const ev = this.events.map(
      (e) =>
        [
          e.t,
          e.action,
          e.kind,
          index(e.actor),
          e.status,
          ...e.targets.map(index),
        ] as number[],
    );
    return { names, ev };
  }
}
