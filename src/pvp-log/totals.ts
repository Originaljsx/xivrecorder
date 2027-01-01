/** Scoreboard numbers and ability totals, added up from the log. */
import { DotTracker } from './dots';
import { LandingTracker } from './landing';
import type { LogLine } from './line';
import {
  type Effect,
  HEAL,
  MatchTracker,
  STATUS_TARGET,
  effectsOf,
  getOrAdd,
  isDamage,
  isPlayer,
} from './tracker';

/**
 * Hurting the one who was KO'd, a status on them, or a heal or status on the one
 * who did it. 10 s in the game, but the log's times are a bit apart.
 */
const ASSIST_MS = 10_500;
/** The log has the KO this long after the last hit at most. */
const KO_DELAY_MS = 3000;
/** The log has the KO this long after it happened. Hits land a bit later. */
const KO_LINE_MS = 2200;
/** Counts as all the HP they had left. Other actions use this for more. */
const INSTANT_KO = 0x3d;
const SEITON_TENCHU = new Set([29515, 29516]);
const MP_LOSS = 10;
const MP_GAIN = 11;
const NO_EFFECT = new Set([20, 55]);
/** Nebula, Chiten and Wreath of Ice. */
const REFLECTS = new Set([3051, 1240, 4316]);

export type Scores = {
  kills: number;
  deaths: number;
  assists: number;
  damageDealt: number;
  damageTaken: number;
};

type Sums = {
  targets: number;
  damage: number;
  heal: number;
  mpDrain: number;
  mpGain: number;
  statusHits: number;
  statusMisses: number;
};

const noSums = (): Sums => ({
  targets: 0,
  damage: 0,
  heal: 0,
  mpDrain: 0,
  mpGain: 0,
  statusHits: 0,
  statusMisses: 0,
});

export type AbilityTotals = Sums & {
  id: number;
  /** Damage or healing over time. `id` is the status. */
  isStatus?: true;
  casts: number;
  /** By player. `targets` is how often it hit them. */
  on: Record<string, Sums>;
};

/** Who a knockout counts for, and what in the arena did it. */
export type Credit = { killer?: string; npc?: number };

type Totals = {
  scores: Scores;
  abilities: Map<string, AbilityTotals>;
  /** By action ID, who the last use has hit so far. */
  hit: Map<number, Set<string>>;
  /** Who hurt them, and when, the latest last. */
  hurtBy: Map<string, number>;
  /** Who healed them or put a status on them, and when. */
  touchedBy: Map<string, number[]>;
  foes: Set<string>;
};

const empty = (): Totals => ({
  scores: {
    kills: 0,
    deaths: 0,
    assists: 0,
    damageDealt: 0,
    damageTaken: 0,
  },
  abilities: new Map(),
  hit: new Map(),
  hurtBy: new Map(),
  touchedBy: new Map(),
  foes: new Set(),
});

export class TotalsTracker extends MatchTracker {
  private players = new Map<string, Totals>();

  private dots = new DotTracker();

  private landing = new LandingTracker(KO_LINE_MS);

  /** BNpcName IDs of what belongs to the arena. */
  private npcs = new Map<string, number>();

  private credits = new Map<string, Credit>();

  /** Who used it, by the number the log gives each action. */
  private usedBy = new Map<string, string>();

  /** Whose hit took them to 0 HP. Nobody if it was something else. */
  private finisher = new Map<string, string | undefined>();

  /** The status they reflect damage with. A job only has one. */
  private reflects = new Map<string, number>();

  protected clear() {
    this.players.clear();
    this.npcs.clear();
    this.dots.clear();
    this.landing.clear();
    this.reflects.clear();
    this.usedBy.clear();
    this.finisher.clear();
  }

  protected begin() {
    this.dots.begin();
    for (const totals of this.players.values()) {
      totals.scores = empty().scores;
    }
  }

  private of(id: string) {
    return getOrAdd(this.players, id, empty);
  }

  /** Of their last knockout. */
  creditOf(victim: string): Credit {
    return this.credits.get(victim) ?? {};
  }

  /** NPCs are kept with the players, under their BNpcName ID. */
  private actorOf(id: string) {
    return this.playerOf(id) ?? this.npcs.get(id)?.toString();
  }

  private ability(player: string, id: number, isStatus?: true) {
    const { abilities } = this.of(player);
    return getOrAdd(abilities, `${isStatus ?? ''}${id}`, () => ({
      id,
      ...(isStatus && { isStatus }),
      casts: 0,
      on: {},
      ...noSums(),
    }));
  }

  private count(ability: AbilityTotals, on: string, key: keyof Sums, n = 1) {
    ability[key] += n;
    if (isPlayer(on)) (ability.on[on] ??= noSums())[key] += n;
  }

  private hurt(source: string | undefined, target: string, n: number, t = 0) {
    if (source) this.of(source).scores.damageDealt += n;
    if (!isPlayer(target)) return;
    const { scores, hurtBy } = this.of(target);
    scores.damageTaken += n;
    if (!source) return;
    hurtBy.delete(source);
    hurtBy.set(source, t);
    if (source === target) return;
    this.of(target).foes.add(source);
    this.of(source).foes.add(target);
  }

  private action(f: LogLine, t: number) {
    const source = this.playerOf(f[2]);
    const actor = this.actorOf(f[2]);
    if (!actor) {
      for (const effect of effectsOf(f)) {
        if (isDamage(effect)) this.hurt(undefined, f[6], effect.amount, t);
      }
      return;
    }
    const id = parseInt(f[4], 16);
    const ability = this.ability(actor, id);
    const isUse = Boolean(f[53]) && f[53] !== '0000';
    const hit = getOrAdd(this.of(actor).hit, id, () => new Set<string>());
    if (isUse && Number(f[45]) === 0) {
      hit.clear();
      ability.casts += 1;
    }
    const target = f[6];
    if (!target || target === 'E0000000') return;
    if (!hit.has(target)) {
      hit.add(target);
      this.count(ability, target, 'targets');
    }
    for (const effect of effectsOf(f))
      this.effect(f, t, source, ability, effect);
  }

  private effect(
    f: LogLine,
    t: number,
    source: string | undefined,
    ability: AbilityTotals,
    effect: Effect,
  ) {
    const target = f[6];
    const { type, amount, reflected } = effect;
    const add = (key: keyof Sums, n?: number) =>
      this.count(ability, reflected ? f[2] : target, key, n);
    if (isDamage(effect)) {
      if (reflected) {
        this.hurt(this.playerOf(target), f[2], amount, t);
        this.reflected(target, f[2], amount);
        return;
      }
      this.hurt(source, target, amount, t);
      if (source && isPlayer(target)) {
        this.landing.add(f, t, target, () => {
          this.of(source).scores.damageDealt -= amount;
          this.of(target).scores.damageTaken -= amount;
        });
      }
      add('damage', amount);
    } else if (type === INSTANT_KO && SEITON_TENCHU.has(ability.id)) {
      this.hurt(source, target, Number(f[24]) || 0, t);
    } else if (type === HEAL) {
      add('heal', amount);
      this.touched(source, reflected ? f[2] : target, t);
    } else if (type === MP_LOSS) add('mpDrain', amount);
    else if (type === MP_GAIN) add('mpGain', amount);
    else if (reflected) return;
    else if (type === STATUS_TARGET) add('statusHits');
    else if (NO_EFFECT.has(type)) add('statusMisses');
  }

  private reflected(by: string, attacker: string, amount: number) {
    const player = this.playerOf(by);
    const status = this.reflects.get(by);
    if (!player || !status) return;
    const ability = this.ability(player, status, true);
    ability.casts += 1;
    this.count(ability, attacker, 'targets');
    this.count(ability, attacker, 'damage', amount);
  }

  private tick(f: LogLine, t: number) {
    const amount = parseInt(f[6], 16) || 0;
    const source = this.playerOf(f[17]);
    const status = parseInt(f[5], 16) || 0;
    if (f[4] === 'DoT' && !status) {
      for (const id of this.dots.tick(f[2], amount, t))
        this.hurt(this.playerOf(id), f[2], 0, t);
    } else if (f[4] === 'DoT') this.hurt(source, f[2], amount, t);
    else this.touched(source, f[2], t);
    const actor = this.actorOf(f[17]);
    if (!actor || !status) return;
    const ability = this.ability(actor, status, true);
    ability.casts += 1;
    this.count(ability, f[2], 'targets');
    this.count(ability, f[2], f[4] === 'DoT' ? 'damage' : 'heal', amount);
  }

  private joined(f: LogLine) {
    const name = Number(f[9]);
    if (name && !this.playerOf(f[2])) this.npcs.set(f[2], name);
  }

  private died(f: LogLine, t: number) {
    if (!isPlayer(f[2])) return;
    this.dots.died(f[2]);
    this.landing.died(f[2], t);
    const { scores, hurtBy } = this.of(f[2]);
    // The log has no killer when it was damage over time.
    const killer =
      this.playerOf(f[4]) ??
      this.finisher.get(f[2]) ??
      [...hurtBy.keys()].at(-1);
    this.finisher.delete(f[2]);
    scores.deaths += 1;
    this.credits.set(f[2], {
      killer: killer === f[2] ? undefined : killer,
      npc: this.npcs.get(f[4]),
    });
    if (killer && killer !== f[2]) this.of(killer).scores.kills += 1;
    const ko = Math.max(t - KO_DELAY_MS, ...hurtBy.values());
    for (const [id, { scores: theirs }] of this.players) {
      if (id === killer || id === f[2]) continue;
      const hasHurt = ko - (hurtBy.get(id) ?? 0) < ASSIST_MS;
      if (hasHurt || this.helped(killer, f[2], id, ko)) theirs.assists += 1;
    }
    hurtBy.clear();
  }

  /** Their HP now, and the hit it's from. */
  private sample(id: string, hp: string, sequence?: string) {
    if (!hp) return;
    if (hp !== '0') this.finisher.delete(id);
    else if (!this.finisher.has(id)) {
      const by = this.playerOf(this.usedBy.get(sequence ?? ''));
      this.finisher.set(id, by === id ? undefined : by);
    }
  }

  private helped(
    killer: string | undefined,
    victim: string,
    by: string,
    t: number,
  ) {
    if (!killer) return false;
    const { foes } = this.of(killer);
    const isAlly = [...this.of(by).foes].some((id) => foes.has(id));
    return (
      isAlly &&
      [killer, victim].some((id) =>
        // The log goes on for 2 s before it has the KO.
        this.of(id)
          .touchedBy.get(by)
          ?.some((at) => at <= t && t - at < ASSIST_MS),
      )
    );
  }

  private touched(source: string | undefined, target: string, t: number) {
    if (!source || !isPlayer(target)) return;
    getOrAdd(this.of(target).touchedBy, source, () => []).push(t);
  }

  private gained(f: LogLine, t: number) {
    this.dots.gained(f, t);
    const status = parseInt(f[2], 16);
    if (REFLECTS.has(status)) this.reflects.set(f[7], status);
    this.touched(this.playerOf(f[5]), f[7], t);
  }

  protected line(f: LogLine, t: number) {
    if (f[0] === '03') this.joined(f);
    else if (f[0] === '21' || f[0] === '22') {
      this.usedBy.set(f[44], f[2]);
      this.dots.hit(f, t);
      this.action(f, t);
    } else if (f[0] === '24') this.tick(f, t);
    else if (f[0] === '25') this.died(f, t);
    else if (f[0] === '26') this.gained(f, t);
    else if (f[0] === '30') this.dots.lost(f, t);
    else if (f[0] === '38') this.sample(f[2], f[5]);
    else if (f[0] === '39') this.sample(f[2], f[4]);
    else if (f[0] === '37') {
      this.landing.landed(f);
      this.sample(f[2], f[5], f[4]);
    }
  }

  /** Hit before the match ended, but the log has the knockout after it. */
  late(f: LogLine, t: number) {
    this.died(f, t);
  }

  /** The match was over when it landed, so it doesn't count. */
  landedLate(f: LogLine) {
    this.landing.missed(f);
  }

  result() {
    for (const { src, target, amount } of this.dots.hits()) {
      this.hurt(this.playerOf(src), target, amount);
    }
    return Object.fromEntries(
      [...this.players].map(([id, { scores, abilities }]) => [
        id,
        { scores, abilities: [...abilities.values()] },
      ]),
    );
  }
}
