/**
 * Builds a replay of a CC match from the log: positions, HP/MP, targets,
 * actions, casts, statuses and knockouts.
 * Most log lines have a position, which gives 4-5 samples a second per player.
 */
import type { LogLine } from './line';
import type { Replay, ReplayActor, ReplayEvent } from './types';
import {
  HEAL,
  MATCH_END,
  MATCH_START,
  effectsOf,
  getOrAdd,
  isDamage,
  isPlayer,
  statusOf,
} from './tracker';

export const REPLAY_VERSION = 12;
/** Statuses to keep the stacks of: Relentless Shrapnel and Celestial River. */
const STACKING = [3053, 3105];
/** A zone change this long after the start ends the match. */
const ZONE_GRACE_MS = 30_000;
/** BNpcName ID. The name itself depends on the game's language. */
const CRYSTAL = '11350';
const NO_TARGET = new Set(['', '0', 'E0000000']);

/** Has no position in the log. It's always under the ninja. */
const DOTON = 29514;
/**
 * Mesotes (cast and move), Advent of Chocobastion, Summon Seraph, Bishop,
 * Salted Earth, Doton. Then the summoner's Bahamut and Phoenix.
 */
const GROUND_CIRCLES = new Set([
  29266,
  29267,
  39215,
  29237,
  29412,
  29094,
  DOTON,
  29673,
  29678,
]);

/** Put at the caster if the log doesn't have OverlayPlugin's lines. */
const AT_CASTER = new Set([29094, DOTON, 39215]);

/** A disconnect removes at least this many players within a few seconds. */
const LOST_PLAYERS = 4;
const LOST_MS = 3000;

/** Where position (x) and HP start on each type of line. */
const POSITION: Readonly<Record<string, number>> = {
  '03': 17,
  '20': 9,
  '24': 13,
  '37': 11,
  '38': 11,
  '39': 10,
};
const VITALS: Readonly<Record<string, number>> = {
  '03': 11,
  '24': 7,
  '37': 5,
  '38': 5,
  '39': 4,
};

/** NaN if the field is empty or missing. */
const numberOf = (field: string | undefined) =>
  field ? Math.round(Number(field) * 100) / 100 : NaN;

/** [amount, 1 damage | 2 heal]. Damage wins if an action does both. */
export const decodeEffect = (f: LogLine, at = 8): [number, number] => {
  const effects = effectsOf(f, at);
  const damage = effects.find(isDamage);
  if (damage) return [damage.amount, 1];
  const heal = effects.find((e) => e.type === HEAL);
  return heal ? [heal.amount, 2] : [0, 0];
};

type Live = {
  actor: ReplayActor;
  index: number;
  targets: { t: number; id: string | undefined }[];
};

/** Adds [t, ...values], unless they're the same as the last. */
const sample = (to: number[], t: number, values: number[]) => {
  const size = values.length + 1;
  const last = to.slice(-size);
  if (last.length && values.every((v, i) => v === last[i + 1])) return;
  if (last[0] === t) to.length -= size;
  to.push(t, ...values);
};

export class ReplayBuilder {
  private live = new Map<string, Live>();

  private events: ReplayEvent[] = [];

  private t0 = NaN;

  private last = 0;

  private zone = 0;

  private start?: number;

  private end?: number;

  private done = false;

  /** What the log doesn't say, in case it never does. */
  private guessed = new Set<ReplayEvent>();

  private hasPlaces = false;

  /** Set by OverlayPlugin's lines. Others don't have all of its way. */
  hasCrystal = false;

  /** AoEs are logged as one line per target. Merge them. */
  private actions = new Map<string, Extract<ReplayEvent, { k: 'a' }>>();

  constructor(private matchStart: number) {}

  private zoned(f: LogLine, t: number) {
    if (t > this.matchStart + ZONE_GRACE_MS) {
      this.done = true;
      return;
    }
    this.live.clear();
    this.events = [];
    this.actions.clear();
    this.t0 = NaN;
    this.last = 0;
    this.start = undefined;
    this.end = undefined;
    this.zone = parseInt(f[2], 16) || 0;
  }

  private rel(t: number) {
    if (Number.isNaN(this.t0)) this.t0 = t;
    const rel = Math.max(0, Math.round(t - this.t0));
    this.last = Math.max(this.last, rel);
    return rel;
  }

  private get(id: string, name = '', crystal = false): Live | undefined {
    const known = this.live.get(id);
    if (known) known.actor.name ||= name;
    if (known || !(isPlayer(id) || crystal)) return known;
    const kind = crystal ? 'crystal' : 'player';
    const actor: ReplayActor = { id, name, kind, pos: [], vit: [], tgt: [] };
    const added = { actor, index: this.live.size, targets: [] };
    this.live.set(id, added);
    return added;
  }

  private player(id: string, name?: string) {
    const l = this.get(id, name);
    return l?.actor.kind === 'player' ? l : undefined;
  }

  private indexOf(id: string) {
    return this.live.get(id)?.index ?? -1;
  }

  private position({ actor }: Live, t: number, fields: (string | undefined)[]) {
    const [x = NaN, y = NaN, z = NaN, h = NaN] = fields.map(numberOf);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const [lastZ = 0, lastH = 0] = actor.pos.slice(-2);
    const values = [
      x,
      y,
      Number.isNaN(z) ? lastZ : z,
      Number.isNaN(h) ? lastH : h,
    ];
    sample(actor.pos, this.rel(t), values);
  }

  private vitals({ actor }: Live, t: number, fields: (string | undefined)[]) {
    if (actor.kind !== 'player' || !fields[0]) return;
    const [, , lastMax = 0, lastMp = 0] = actor.vit.slice(-4);
    const [hp = NaN, max = NaN, mp = NaN] = fields.map(numberOf);
    const maxHp = Number.isNaN(max) ? lastMax : max;
    if (!Number.isFinite(hp) || !maxHp) return;
    const values = [hp, maxHp, Number.isNaN(mp) ? lastMp : mp];
    sample(actor.vit, this.rel(t), values);
  }

  /** Lines that only say how someone is doing. */
  private state(f: LogLine, t: number) {
    const type = f[0];
    const l = this.get(f[2], f[3], type === '03' && f[9] === CRYSTAL);
    if (!l) return undefined;
    const position = POSITION[type];
    const vitals = VITALS[type];
    // Other lines are behind where the game puts the crystal.
    const isExact = l.actor.kind === 'player' || type === '03';
    if (position && isExact)
      this.position(l, t, f.slice(position, position + 4));
    if (vitals) this.vitals(l, t, f.slice(vitals, vitals + 3));
    return l;
  }

  private shield({ actor }: Live, t: number, percent: string | undefined) {
    const n = numberOf(percent);
    if (actor.kind !== 'player' || Number.isNaN(n)) return;
    actor.shield ??= [];
    if ((actor.shield.at(-1) ?? 0) !== n) actor.shield.push(this.rel(t), n);
  }

  private memory(f: LogLine, t: number) {
    if (f[2] === 'Remove') return;
    const fields: Record<string, string | undefined> = {};
    for (let i = 4; i < f.length; i += 2) {
      if (f[i]) fields[f[i] ?? ''] = f[i + 1];
    }
    const l = this.get(f[3], fields.Name);
    // The crystal's are behind and cut corners, unlike the ones in "moved".
    if (!l || l.actor.kind === 'crystal') return;
    const { actor } = l;
    actor.job ??= Number(fields.Job) || undefined;
    const { PosX, PosY, PosZ, Heading } = fields;
    if (PosX ?? PosY ?? PosZ ?? Heading) {
      const [, x, y] = actor.pos.slice(-5);
      // "Add" leaves out fields that are 0.
      const missing = f[2] === 'Add' ? 0 : '';
      this.position(l, t, [
        PosX ?? String(x ?? missing),
        PosY ?? String(y ?? missing),
        PosZ,
        Heading,
      ]);
    }
    const [, hp, maxHp] = actor.vit.slice(-4);
    if (fields.CurrentMP !== undefined && hp !== undefined) {
      this.vitals(l, t, [String(hp), String(maxHp), fields.CurrentMP]);
    }
    const target = fields.PCTargetID ?? fields.NPCTargetID;
    if (target === undefined || actor.kind !== 'player') return;
    const id = NO_TARGET.has(target) ? undefined : target;
    if (id !== l.targets.at(-1)?.id) l.targets.push({ t: this.rel(t), id });
  }

  private action(f: LogLine, t: number) {
    if (!f[44]) return;
    const src = this.get(f[2], f[3]);
    const tgt = this.get(f[6], f[7]);
    if (src) {
      if (src.actor.kind === 'player') this.position(src, t, f.slice(40, 44));
      this.vitals(src, t, f.slice(34, 37));
    }
    if (tgt && tgt !== src) {
      if (tgt.actor.kind === 'player') this.position(tgt, t, f.slice(30, 34));
      this.vitals(tgt, t, f.slice(24, 27));
    }
    if ((!src && !tgt) || src?.actor.kind === 'crystal') return;
    const event = getOrAdd(this.actions, `${f[2]}:${f[44]}`, () => {
      const added: Extract<ReplayEvent, { k: 'a' }> = {
        t: this.rel(t),
        k: 'a',
        s: src?.index ?? -1,
        id: parseInt(f[4], 16) || 0,
        g: [],
      };
      // The rotation is only sent with the use. The hits come later.
      if (f[53] && f[53] !== '0000') added.u = true;
      this.events.push(added);
      if (added.u && src) this.guess(src, added.id, added.t);
      return added;
    });
    if (!tgt) return;
    const [amount, kind] = decodeEffect(f);
    if (tgt !== src || kind) event.g.push([tgt.index, amount, kind]);
  }

  private guess({ actor, index: s }: Live, id: number, t: number) {
    const [x, y] = actor.pos.slice(-4);
    if (!AT_CASTER.has(id) || x === undefined || y === undefined) return;
    const event: ReplayEvent = { t, k: 'p', s, id, x, y };
    this.guessed.add(event);
    this.events.push(event);
  }

  /** Target position. The second flag says if there is one. */
  private placed(f: LogLine, t: number) {
    this.hasPlaces = true;
    const id = parseInt(f[3], 16);
    const l = this.live.get(f[2]);
    if (!l || !GROUND_CIRCLES.has(id)) return;
    const given = f[5] === '1' && f[6];
    if (!given && id !== DOTON) return;
    const [x = NaN, y = NaN] = given
      ? [numberOf(f[6]), numberOf(f[7])]
      : l.actor.pos.slice(-4);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.events.push({ t: this.rel(t), k: 'p', s: l.index, id, x, y });
  }

  private joined(f: LogLine, t: number) {
    const actor = this.state(f, t)?.actor;
    if (!actor) return;
    // Back after a disconnect.
    if (actor.away && actor.away.length % 2) actor.away.push(this.rel(t));
    actor.job = parseInt(f[4], 16) || actor.job;
  }

  private left(f: LogLine, t: number) {
    const actor = this.live.get(f[2])?.actor;
    // Everyone leaves once it's over.
    if (actor?.kind !== 'player' || this.end !== undefined) return;
    actor.away ??= [];
    if (actor.away.length % 2 === 0) actor.away.push(this.rel(t));
  }

  private casting(f: LogLine, t: number) {
    const s = this.state(f, t)?.index;
    if (s === undefined) return;
    const id = parseInt(f[4], 16) || 0;
    const [g, d] = [this.indexOf(f[6]), Number(f[8]) || 0];
    this.events.push({ t: this.rel(t), k: 'c', s, id, g, d });
  }

  private cancelled(f: LogLine, t: number) {
    const s = this.live.get(f[2])?.index;
    if (s !== undefined) this.events.push({ t: this.rel(t), k: 'x', s });
  }

  private died(f: LogLine, t: number) {
    const s = this.player(f[2], f[3])?.index;
    if (s === undefined) return;
    this.events.push({ t: this.rel(t), k: 'd', s, g: this.indexOf(f[4]) });
  }

  private gained(f: LogLine, t: number) {
    const { status: id, src, tgt, secs: d, stacks } = statusOf(f);
    const s = this.player(tgt, f[8])?.index;
    if (s === undefined) return;
    const g = this.indexOf(src);
    const c = STACKING.includes(id) ? { c: stacks || 1 } : undefined;
    this.events.push({ t: this.rel(t), k: 's', s, id, g, d, ...c });
  }

  private lost(f: LogLine, t: number) {
    const { status: id, tgt } = statusOf(f);
    const s = this.player(tgt)?.index;
    if (s !== undefined) this.events.push({ t: this.rel(t), k: 'r', s, id });
  }

  private marked(f: LogLine, t: number) {
    // The name can be the previous player's, so only use the ID.
    const s = this.player(f[6])?.index;
    const id = Number(f[3]);
    if (s === undefined || !Number.isInteger(id)) return;
    this.events.push({ t: this.rel(t), k: 'm', s, id, on: f[2] === 'Add' });
  }

  private command(f: LogLine, t: number) {
    if (f[3] === MATCH_START) this.start = this.rel(t);
    else if (f[3] === MATCH_END) this.end = this.rel(t);
  }

  private moved(f: LogLine, t: number) {
    const l = this.live.get(f[2]);
    if (!l) return;
    if (l.actor.kind === 'crystal') this.hasCrystal = true;
    this.position(l, t, [f[6], f[7], f[8], f[3]]);
  }

  /** After the end, only the crystal still counts. */
  lastMove(f: LogLine, t: number) {
    const isCrystal = this.live.get(f[2])?.actor.kind === 'crystal';
    if (isCrystal && (f[0] === '270' || f[0] === '271')) this.moved(f, t);
  }

  private updated(f: LogLine, t: number) {
    const l = this.state(f, t);
    if (l) this.shield(l, t, f[9]);
  }

  add(f: LogLine, t: number): void {
    if (this.done) return;
    switch (f[0]) {
      case '01':
        return this.zoned(f, t);
      case '03':
        return this.joined(f, t);
      case '04':
        return this.left(f, t);
      case '20':
        return this.casting(f, t);
      case '21':
      case '22':
        return this.action(f, t);
      case '23':
        return this.cancelled(f, t);
      case '24':
      case '39':
        return void this.state(f, t);
      case '25':
        return this.died(f, t);
      case '26':
        return this.gained(f, t);
      case '29':
        return this.marked(f, t);
      case '30':
        return this.lost(f, t);
      case '33':
        return this.command(f, t);
      case '37':
      case '38':
        return this.updated(f, t);
      case '261':
        return this.memory(f, t);
      case '264':
        return this.placed(f, t);
      case '270':
      case '271':
        return this.moved(f, t);
      default:
    }
  }

  /**
   * Without the players that were only gone because the log's own player was
   * disconnected.
   */
  private awayOf({ away }: ReplayActor) {
    const starts = [...this.live.values()].flatMap(
      ({ actor }) => actor.away?.filter((_, i) => i % 2 === 0) ?? [],
    );
    const isLost = (at: number) =>
      starts.filter((t) => Math.abs(t - at) < LOST_MS).length >= LOST_PLAYERS;
    const left = away?.filter((_, i) => !isLost(away[i - (i % 2)] ?? 0));
    return left?.length ? { away: left } : { away: undefined };
  }

  /** Null if there was no match. */
  build(): Replay | null {
    // Drop players who never moved or fought, e.g. seen in the city before
    // queueing.
    const keep = [...this.live.values()].filter(
      ({ actor }) =>
        actor.pos.length && (actor.kind === 'crystal' || actor.vit.length),
    );
    if (!keep.some((l) => l.actor.kind === 'player')) return null;

    const indexes = new Map(keep.map((l, i) => [l.index, i]));
    const kept = (i: number) => indexes.get(i) ?? -1;
    const events = this.events.flatMap((e): ReplayEvent[] => {
      if (this.hasPlaces && this.guessed.has(e)) return [];
      const s = kept(e.s);
      if (e.k === 'a') {
        const g = e.g
          .map(([i = -1, ...rest]) => [kept(i), ...rest])
          .filter(([i = -1]) => i >= 0);
        return s < 0 && !g.length ? [] : [{ ...e, s, g }];
      }
      if (s < 0) return [];
      return ['g' in e ? { ...e, s, g: kept(e.g) } : { ...e, s }];
    });
    return {
      v: REPLAY_VERSION,
      zone: this.zone,
      t0: this.t0,
      length: this.last,
      start: this.start,
      end: this.end,
      actors: keep.map(({ actor, targets }) => ({
        ...actor,
        ...this.awayOf(actor),
        tgt: targets.flatMap(({ t, id }) => [
          t,
          id ? kept(this.indexOf(id)) : -1,
        ]),
      })),
      events,
    };
  }
}
