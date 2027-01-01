/**
 * Mitigation, amplification, defensives and crowd control in a CC match.
 * Keep in sync with MitigationData.cs, AmplificationData.cs and
 * KeyActionData.cs in PvP Tracker Plus.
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
import type { LogLine } from './line';
import {
  Amounts,
  Effect,
  MatchTracker,
  STATUS_TARGET,
  addTo,
  effectsOf,
  expiry,
  getOrAdd,
  isDamage,
  isPlayer,
  rounded,
  statusOf,
  sumOf,
} from './tracker';
import { TYPICAL_DAMAGE } from './typicalDamage';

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
  /** Damage buff on allies. 6 is medicine kits in PvP Tracker Plus. */
  Amplification = 7,
}

export type Modifier = {
  /** Share of the damage, per stack if `perStack`. */
  by: number;
  /** Who has the status. */
  on: 'target' | 'attacker';
  /** Only between the holder and whoever applied it. */
  sourceOnly?: boolean;
  perStack?: boolean;
};

const GUARD_STATUS = 3054;
/** After Shield Smite or Chain Stratagem. */
const GUARD_HALVED = 3673;
/**
 * Anything above this on a guarding player ignored Guard (Enchanted Riposte,
 * Seiton Tenchu etc.).
 */
const GUARD_IGNORED_ABOVE = 1200;

export const MITIGATION: Readonly<Record<number, Modifier | undefined>> = {
  [GUARD_STATUS]: { by: 0.99, on: 'target' },
  [GUARD_HALVED]: { by: 0.5, on: 'target' },
  2282: { by: 0.08, on: 'target' }, // Embolden
  1452: { by: 0.1, on: 'target' }, // Lady of Crowns
  4320: { by: 0.5, on: 'target' }, // Forte
  1415: { by: 0.1, on: 'target' }, // Protect
  3088: { by: 0.1, on: 'target' }, // Catalyze
  5531: { by: 0.15, on: 'target' }, // Mountain Buster
  3224: { by: 0.25, on: 'target' }, // Radiant Aegis
  3037: { by: 0.2, on: 'target' }, // Salted Earth
  2052: { by: 0.2, on: 'target' }, // Fan Dance
  1240: { by: 0.33, on: 'target' }, // Chiten
  4117: { by: 0.25, on: 'target' }, // Chocobastion
  4295: { by: 0.1, on: 'target' }, // Heart of Corundum
  2178: { by: 0.25, on: 'target' }, // Warden's Grace
  4096: { by: 0.5, on: 'target' }, // Hardened Scales
  4316: { by: 0.2, on: 'target' }, // Wreath of Ice
  3188: { by: 0.15, on: 'target' }, // Shield Oath
  4304: { by: 0.15, on: 'target' }, // Doton
  3210: { by: 0.33, on: 'target' }, // Phalanx
  3162: { by: 0.25, on: 'target' }, // Honing Dance
  3052: { by: 0.25, on: 'target' }, // Relentless Rush
  3106: { by: 0.1, on: 'attacker', perStack: true }, // Celestial Tide
  3179: { by: 0.5, on: 'attacker', sourceOnly: true }, // Horrid Roar
  4333: { by: 0.33, on: 'attacker' }, // Lethargy
  3256: { by: 0.1, on: 'attacker' }, // Orogeny
  3232: { by: 0.5, on: 'attacker' }, // Revelation
  3242: { by: 0.15, on: 'attacker', sourceOnly: true }, // Monomachy
};

const AMPLIFICATION: Readonly<Record<number, Modifier | undefined>> = {
  3053: { by: 0.05, on: 'target', perStack: true }, // Relentless Shrapnel
  3154: { by: 0.2, on: 'target' }, // Chain Saw
  3085: { by: 0.2, on: 'target' }, // Miracle of Nature
  4283: { by: 0.1, on: 'target' }, // Shield Smite
  3029: { by: 0.1, on: 'target' }, // Onslaught
  1406: { by: 0.1, on: 'target' }, // Chain Stratagem
  1451: { by: 0.1, on: 'target' }, // Lord of Crowns
  3113: { by: 0.1, on: 'target' }, // Toxikon
  4303: { by: 0.1, on: 'target' }, // Dokumori
  4111: { by: 0.1, on: 'target' }, // Clawed Muse
  3105: { by: 0.1, on: 'attacker', perStack: true }, // Celestial River
  3145: { by: 0.1, on: 'attacker' }, // Heroes' Fantasia (Final Fantasia)
  3139: { by: 0.05, on: 'attacker' }, // Frontline March
  4119: { by: 0.1, on: 'attacker' }, // Star Prism
  3093: { by: 0.1, on: 'attacker' }, // Desperate Measures
  2282: { by: 0.08, on: 'attacker' }, // Embolden
  2022: { by: 0.1, on: 'attacker' }, // Saber Dance
};

/** Left out of the amplification stat, as nobody gives them to others. */
const OWN_AMPLIFICATION: Readonly<Record<number, Modifier | undefined>> = {
  3243: { by: 0.15, on: 'attacker' }, // Displacement
  3242: { by: 0.15, on: 'target', sourceOnly: true }, // Monomachy
  2994: { by: 0.05, on: 'attacker', perStack: true }, // Hardcore
  3177: { by: 0.15, on: 'target' }, // Life of the Dragon
};

/**
 * Invulnerabilities. Mesotes only works against enemies without Lype, so
 * Hallowed Ground gets the credit if both are up.
 */
export const NULLIFYING: readonly number[] = [
  1302, // Hallowed Ground
  3119, // Mesotes
];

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
export const LIMIT_BREAKS: ReadonlySet<number> = new Set([
  29069, 29083, 29097, 29130, 29131, 29469, 29230, 41502, 29255, 29266, 29267,
  29485, 29497, 29498, 29499, 29515, 29516, 29537, 29553, 39190, 29401, 29415,
  29432, 29662, 29673, 29675, 29678, 29680, 41498, 39215,
]);

/** Same player and action within this time is one use. */
const MERGE_MS = 1500;

export type Applied = { src: string; stacks: number };
type StatusOn = Applied & { until: number };
type Active = Iterable<readonly [number, Applied]>;
type Share = { src: string; status: number; amount: number };

/** Splits `total(weights)` between the statuses that apply, by weight. */
const split = (
  modifiers: Readonly<Record<number, Modifier | undefined>>,
  active: Record<Modifier['on'], Active>,
  applies: (status: number, on: Applied, m: Modifier) => boolean,
  weigh: (by: number) => number,
  total: (weights: number) => number,
): Share[] => {
  const shares = (['target', 'attacker'] as const).flatMap((side) =>
    [...active[side]].flatMap(([status, on]) => {
      const m = modifiers[status];
      if (m?.on !== side || !applies(status, on, m)) return [];
      const stacks = m.perStack ? Math.max(1, on.stacks) : 1;
      return [{ src: on.src, status, amount: weigh(m.by * stacks) }];
    }),
  );
  const weights = shares.reduce((sum, s) => sum + s.amount, 0);
  return shares.map((s) => ({
    ...s,
    amount: (total(weights) * s.amount) / weights,
  }));
};

export const splitMitigation = (
  damage: number,
  attacker: string,
  target: string,
  onTarget: Active,
  onAttacker: Active = [],
) =>
  split(
    MITIGATION,
    { target: onTarget, attacker: onAttacker },
    (status, on, m) =>
      (!m.sourceOnly || on.src === (m.on === 'target' ? attacker : target)) &&
      (status !== GUARD_STATUS || damage <= GUARD_IGNORED_ABOVE),
    (by) => -Math.log(1 - Math.min(0.99, by)),
    // exp(weights) = 1 / product(1 - r)
    (weights) => damage * (Math.exp(weights) - 1),
  );

/** Skips the attacker's own buffs. */
export const splitAmplification = (
  damage: number,
  attacker: string,
  onTarget: Active,
  onAttacker: Active = [],
) =>
  split(
    AMPLIFICATION,
    { target: onTarget, attacker: onAttacker },
    () => true,
    (by) => Math.log(1 + by),
    // exp(-weights) = 1 / product(1 + b)
    (weights) => damage * (1 - Math.exp(-weights)),
  ).filter((s) => s.src !== attacker);

/** What a hit with these on is multiplied by. */
export const damageFactor = (
  attacker: string,
  target: string,
  onTarget: Active,
  onAttacker: Active,
) => {
  const active = { target: onTarget, attacker: onAttacker };
  const product = (modifiers: typeof MITIGATION, sign: 1 | -1) =>
    split(
      modifiers,
      active,
      (_, on, m) =>
        !m.sourceOnly || on.src === (m.on === 'target' ? attacker : target),
      (by) => Math.log(1 + sign * by),
      (weights) => weights,
    ).reduce((sum, s) => sum + s.amount, 0);
  return Math.exp(
    product(MITIGATION, -1) +
      product(AMPLIFICATION, 1) +
      product(OWN_AMPLIFICATION, 1),
  );
};

export type KeyAction = {
  /** Epoch ms. */
  t: number;
  action: number;
  kind: KeyActionKind;
  /** Player IDs. */
  actor: string;
  status: number;
  targets: string[];
};

type Use = {
  kind: KeyActionKind;
  status: number;
  /** The target was affected. */
  landed: boolean;
};

/** What makes an action worth showing on the timeline, if anything. */
const effectOf = (
  action: number,
  effects: Effect[],
  onOther: boolean,
): Use | undefined => {
  const amplifies = AMPLIFIES.get(action);
  if (amplifies !== undefined) {
    return {
      kind: KeyActionKind.Amplification,
      status: amplifies,
      landed: onOther && amplifies !== SABER_DANCE_STATUS,
    };
  }
  if (DEFENSIVES.has(action)) {
    return { kind: KeyActionKind.Defensive, status: 0, landed: onOther };
  }
  if (GUARD_ACTIONS.has(action)) {
    return { kind: KeyActionKind.Guard, status: 0, landed: false };
  }
  if (!onOther) return undefined;
  const applied = effects
    .filter((e) => e.type === STATUS_TARGET)
    .map((e) => e.status);
  const hard = applied.findLast((id) => HARD_CONTROL.has(id));
  const soft = applied.find((id) => SOFT_CONTROL.has(id));
  const vulnerability = applied.find((id) => VULNERABILITIES.has(id));
  if (hard || effects.some((e) => isDisplacement(e.type))) {
    const status = hard ?? soft ?? 0;
    return { kind: KeyActionKind.CrowdControl, status, landed: true };
  }
  if (soft) return { kind: KeyActionKind.Hinder, status: soft, landed: true };
  if (!vulnerability) return undefined;
  return {
    kind: KeyActionKind.Vulnerability,
    status: vulnerability,
    landed: true,
  };
};

const merge = (event: KeyAction, kind: KeyActionKind, status: number) => {
  const { Vulnerability } = KeyActionKind;
  // Only use a vulnerability's status if there's nothing else.
  const isBetter =
    HARD_CONTROL.has(status) ||
    !event.status ||
    (event.kind === Vulnerability && status !== 0);
  if (kind !== Vulnerability && isBetter) event.status = status;
  if (kind < event.kind) event.kind = kind;
};

const addTarget = (e: KeyAction, player: string) => {
  if (!e.targets.includes(player)) e.targets.push(player);
};

export type MitigationStat = {
  total: number;
  by: Amounts;
  /** Part of `total` from Guard. */
  guard: number;
};

export class ActionTracker extends MatchTracker {
  private statuses = new Map<string, Map<number, StatusOn>>();

  /** By player and status ID. */
  private mitigation = new Map<string, Amounts>();

  /** Extra damage on other players' hits, by player and status ID. */
  private amplification = new Map<string, Amounts>();

  /** Damage of each hit this match. Fallback for typicalDamage.ts. */
  private seen = new Map<number, number[]>();

  private events: KeyAction[] = [];

  /** Recent Shield Smites and Chain Stratagems. */
  private crackHits: {
    t: number;
    actor: string;
    action: number;
    tgt: string;
    landed: boolean;
  }[] = [];

  protected clear() {
    this.statuses.clear();
    this.seen.clear();
    this.begin();
  }

  protected begin() {
    this.mitigation.clear();
    this.amplification.clear();
    this.events = [];
  }

  private active(id: string, t: number) {
    const on = getOrAdd(this.statuses, id, () => new Map<number, StatusOn>());
    on.forEach((s, status) => {
      if (s.until < t) on.delete(status);
    });
    return on;
  }

  private credit(to: Map<string, Amounts>, shares: Share[]) {
    if (!this.counting) return;
    shares.forEach((s) => {
      const player = this.playerOf(s.src);
      if (!player) return;
      const by = getOrAdd(to, player, () => ({}));
      addTo(by, String(s.status), s.amount);
    });
  }

  /** Absorbed damage was mitigated too, but never shows up as a hit. */
  absorbed(owner: string, hp: number, t: number) {
    this.credit(
      this.mitigation,
      splitMitigation(hp, '', owner, this.active(owner, t)),
    );
  }

  /** Nullified hits have no damage, so use the typical amount. */
  private nullified(target: string, action: number, t: number) {
    const seen = this.seen.get(action) ?? [];
    const amount =
      TYPICAL_DAMAGE[action] ?? seen.reduce((a, b) => a + b, 0) / seen.length;
    const on = this.active(target, t);
    const status = NULLIFYING.find((id) => on.has(id));
    const src = status && on.get(status)?.src;
    if (!src || !amount) return;
    this.credit(this.mitigation, [{ src, status, amount }]);
  }

  /** Credits the last Shield Smite or Chain Stratagem that landed. */
  private guardCracked(tgt: string, t: number) {
    // The log can repeat active statuses.
    if (!this.counting || this.active(tgt, t).has(GUARD_HALVED)) return;
    const hits = this.crackHits.filter(
      (h) => h.tgt === tgt && t - h.t <= GUARD_CRACK_MS,
    );
    // Others may still be in flight.
    const hit = hits.findLast((h) => h.landed) ?? hits.at(-1);
    if (!hit) return;
    this.events.push({
      t,
      action: hit.action,
      kind: KeyActionKind.GuardCrack,
      actor: hit.actor,
      status: GUARD_HALVED,
      targets: [tgt],
    });
  }

  private hit(f: LogLine, effects: Effect[], t: number) {
    const [src, tgt] = [f[2], f[6]];
    const action = parseInt(f[4], 16);
    const attacker = this.ownerOf(src);
    const hits = effects.filter(isDamage);
    if (!hits.length || !isPlayer(tgt) || tgt === attacker) return;
    // Fully absorbed or guarded hits are 0 too, but not flagged.
    if (hits.some((e) => !e.status && e.marker === 1)) {
      this.nullified(tgt, action, t);
    }
    const damage = hits.reduce((sum, e) => sum + e.amount, 0);
    if (damage <= 0) return;
    if (hits.every((e) => e.status && !e.marker)) {
      getOrAdd(this.seen, action, () => []).push(damage);
    }
    const onTarget = this.active(tgt, t);
    // Pets don't have their owner's debuffs.
    const onAttacker = isPlayer(src) ? this.active(src, t) : [];
    this.credit(
      this.mitigation,
      splitMitigation(damage, attacker, tgt, onTarget, onAttacker),
    );
    this.credit(
      this.amplification,
      splitAmplification(damage, attacker, onTarget, onAttacker),
    );
  }

  private use(f: LogLine, effects: Effect[], t: number) {
    const [actor, tgt] = [f[2], f[6]];
    const id = parseInt(f[4], 16);
    if (!isPlayer(actor) || !this.counting || !id || LIMIT_BREAKS.has(id))
      return;
    const onOther = isPlayer(tgt) && tgt !== actor;
    if (onOther && GUARD_CRACK_ACTIONS.has(id)) {
      const landed = f[52] !== '' && Number(f[52]) < USE_ANIMATION_LOCK;
      this.crackHits.push({ t, actor, action: id, tgt, landed });
    }
    const use = effectOf(id, effects, onOther);
    if (!use) return;
    const { kind, status, landed } = use;
    const action = id === STAR_PRISM_ALLIES ? STAR_PRISM : id;

    let event = this.events.findLast(
      (e) => t - e.t <= MERGE_MS && e.action === action && e.actor === actor,
    );
    if (!event) {
      event = { t, action, kind, actor, status, targets: [] };
      this.events.push(event);
    } else merge(event, kind, status);
    if (action !== FAN_DANCE) {
      if (landed) addTarget(event, tgt);
      return;
    }
    for (const player of this.statuses.keys()) {
      const danced =
        this.active(player, t).get(FAN_DANCE_STATUS)?.src === actor;
      if (player !== actor && danced) addTarget(event, player);
    }
  }

  private gained(f: LogLine, t: number) {
    const s = statusOf(f);
    if (!isPlayer(s.tgt)) return;
    const matters =
      MITIGATION[s.status] ??
      AMPLIFICATION[s.status] ??
      NULLIFYING.includes(s.status);
    if (!matters) return;
    if (s.status === GUARD_HALVED) this.guardCracked(s.tgt, t);
    if (s.status === SABER_DANCE_STATUS && s.src !== s.tgt) {
      const dance = this.events.findLast(
        (e) =>
          e.actor === s.src &&
          e.kind === KeyActionKind.Amplification &&
          e.status === SABER_DANCE_STATUS &&
          t - e.t <= SABER_DANCE_MS,
      );
      if (dance) addTarget(dance, s.tgt);
    }
    this.active(s.tgt, t).set(s.status, {
      src: s.src,
      stacks: s.stacks,
      until: expiry(t, s.secs, 1500),
    });
  }

  protected line(f: LogLine, t: number) {
    switch (f[0]) {
      case '21':
      case '22': {
        if (!f[44]) break;
        const effects = effectsOf(f);
        this.hit(f, effects, t);
        this.use(f, effects, t);
        break;
      }
      case '25':
        this.statuses.delete(f[2]);
        break;
      case '26':
        this.gained(f, t);
        break;
      case '30': {
        const { status, src, tgt } = statusOf(f);
        const on = this.statuses.get(tgt);
        // Someone else may have re-applied it since.
        if (on?.get(status)?.src === src) on.delete(status);
        break;
      }
      default:
    }
  }

  /** By player ID. */
  mitigated(): Record<string, MitigationStat> {
    const out: Record<string, MitigationStat> = {};
    this.mitigation.forEach((amounts, player) => {
      const guard = [GUARD_STATUS, GUARD_HALVED].reduce(
        (sum, id) => sum + (amounts[id] ?? 0),
        0,
      );
      const total = sumOf(amounts);
      if (total < 1) return;
      out[player] = {
        total: Math.round(total),
        by: rounded(amounts),
        guard: Math.round(guard),
      };
    });
    return out;
  }

  /** By player ID. */
  amplified(): Record<string, { total: number; by: Amounts }> {
    const out: Record<string, { total: number; by: Amounts }> = {};
    this.amplification.forEach((by, player) => {
      const total = sumOf(by);
      if (total < 1) return;
      out[player] = { total: Math.round(total), by: rounded(by) };
    });
    return out;
  }

  keyActions(): KeyAction[] {
    return this.events;
  }
}
