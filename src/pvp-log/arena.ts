/**
 * The arenas' own events and medicine kits: bombs, feathers, the parade, the
 * heat wave. The log has the objects and NPCs, so a good part of it is worked
 * out from when they come and go. Needs OverlayPlugin's lines.
 */
import type { LogLine } from './line';
import {
  MatchTracker,
  STATUS_TARGET,
  effectsOf,
  isDamage,
  isPlayer,
  statusOf,
} from './tracker';
import type { Replay, ReplayActor } from './types';

export type ArenaEventKind =
  | 'Eruption'
  | 'BombCore'
  | 'Feathers'
  | 'Turbulence'
  | 'PneumaticParade'
  | 'Tsujigiri'
  | 'Onmyojutsu'
  | 'HeatWave'
  | 'Antlion'
  | 'Sabotender'
  | 'Acutender'
  | 'TatamiTwist';

type ArenaMarkerKind =
  | 'Bomb'
  | 'BombOrb'
  | 'Feather'
  | 'Tornado'
  | 'SwiftOrb'
  | 'Yojimbo'
  | 'Onmyoji'
  | 'Gold'
  | 'Antlion'
  | 'Sabotender'
  | 'Acutender'
  | 'Cast'
  | 'TrickFloor'
  | 'Flip'
  | 'GeyserCircle';

/** Times are epoch ms, players are IDs, x is east and y is south. */
export type ArenaEvent = {
  t: number;
  kind: ArenaEventKind;
  players: string[];
  /** Hardcore stacks, or the sabotender's damage. */
  value: number;
};
export type ArenaMarker = {
  kind: ArenaMarkerKind;
  /** Action ID, for casts. */
  id: number;
  start: number;
  end: number;
  x: number;
  y: number;
  /** [t, x, y] of the ones that move. */
  path?: number[];
  /** Who took the gold. */
  player?: string;
};
export type KitPickup = { t: number; player: string; x: number; y: number };
export type ArenaLog = {
  events: ArenaEvent[];
  markers: ArenaMarker[];
  /** Missing without OverlayPlugin, which has the kits. */
  pickups?: KitPickup[];
  /** When the arena's countdown ran out. */
  specials: number[];
};

/** BNpcName ID. */
const NPCS: Partial<Record<string, ArenaMarkerKind>> = {
  11351: 'Bomb',
  11353: 'Feather',
  11352: 'Tornado',
  12278: 'Yojimbo',
  12279: 'Onmyoji',
  12522: 'Antlion',
  12521: 'Sabotender',
  12523: 'Acutender',
  12317: 'TrickFloor',
  // Only its circles are kept.
  12674: 'GeyserCircle',
};
/** Event object ID. */
const OBJECTS: Partial<Record<string, ArenaMarkerKind | 'Kit'>> = {
  '1EB6A0': 'Kit',
  '1EB6A2': 'BombOrb',
  '1EBCCA': 'SwiftOrb',
  '1EB863': 'Gold',
};
const MOVING = new Set<ArenaMarkerKind>([
  'Feather',
  'Tornado',
  'Yojimbo',
  'Onmyoji',
  'Antlion',
  'Sabotender',
  'Acutender',
]);

const HARDCORE = 2994;
const HEAT_WAVE = 3754;
const SANDPEARL_SHROUD = 35755;
const TATAMI_TWIST = 32364;

/** Events closer together than this are the same one. */
const WAVE_MS = 100_000;
const HEAT_WAVE_MS = 60_000;
const ACTION_MS = 3000;

type Hit = 'all' | 'damaged' | 'statused' | 'nobody';
type ActionEvent = {
  kind: ArenaEventKind;
  merge: number;
  /** Who counts as hit by it. */
  who: Hit;
  /** Left out if nobody was hit. */
  needsHit?: true;
};
const ACTIONS: Partial<Record<number, ActionEvent>> = {
  28727: { kind: 'Turbulence', merge: ACTION_MS, who: 'all' },
  // Without a feather.
  28728: { kind: 'Turbulence', merge: ACTION_MS, who: 'nobody' },
  32367: { kind: 'PneumaticParade', merge: 90_000, who: 'nobody' },
  [TATAMI_TWIST]: {
    kind: 'TatamiTwist',
    merge: 500,
    who: 'all',
    needsHit: true,
  },
  32365: {
    kind: 'Tsujigiri',
    merge: ACTION_MS,
    who: 'damaged',
    needsHit: true,
  },
  32366: {
    kind: 'Onmyojutsu',
    merge: ACTION_MS,
    who: 'statused',
    needsHit: true,
  },
  35752: { kind: 'Sabotender', merge: ACTION_MS, who: 'damaged' },
  35753: { kind: 'Acutender', merge: ACTION_MS, who: 'statused' },
  // Devour lands 2s after Landslip.
  35754: { kind: 'Antlion', merge: 10_000, who: 'nobody' },
  35751: { kind: 'Antlion', merge: 10_000, who: 'damaged' },
};

/**
 * From the countdown running out to the event's first sign. The log doesn't
 * have the countdown. From 20 matches on ccstats.
 */
const AFTER_COUNTDOWN: Partial<Record<ArenaEventKind, number>> = {
  Eruption: 3000,
  Turbulence: 200,
  PneumaticParade: 8300,
  HeatWave: 0,
};

const FLIP_MS = 1000;
/** Kits come back this long after they're taken. */
const KIT_MS = 30_000;
/** Objects are removed this long after they're taken. */
const TAKEN_MS = 3100;
const KIT_TAKEN_MS = 3300;
const KIT_HEAL = 30_000;
const KIT_REACH = 12;
const GOLD_REACH = 8;

type Place = { x: number; y: number };
/** Geysers have no marker, only their casts do. */
type Seen = Place & { kind: ArenaMarkerKind; marker?: ArenaMarker };
type Kit = Place & { from: number; gone?: number };

const numberOf = (field: string | undefined) => (field ? Number(field) : NaN);

export class ArenaTracker extends MatchTracker {
  private events: ArenaEvent[] = [];

  private markers: ArenaMarker[] = [];

  private kits: Kit[] = [];

  private npcs = new Map<string, Seen>();

  private objects = new Map<string, ArenaMarker | Kit>();

  private hardcore = new Map<string, number>();

  private last = 0;

  private hasObjects = false;

  protected clear() {
    this.events = [];
    this.markers = [];
    this.kits = [];
    this.npcs.clear();
    this.objects.clear();
    this.hardcore.clear();
  }

  // Nothing to reset: the NPCs are there before the gates open.
  protected begin() {
    this.events = [];
  }

  private happened(
    t: number,
    kind: ArenaEventKind,
    merge: number,
    players: string[] = [],
    value = 0,
  ) {
    const known = merge && this.events.findLast((e) => e.kind === kind);
    if (known && t - known.t <= merge) {
      known.players = [...new Set([...known.players, ...players])];
      known.value = Math.max(known.value, value);
      return;
    }
    this.events.push({ t, kind, players: [...new Set(players)], value });
  }

  private mark(marker: Omit<ArenaMarker, 'id'> & { id?: number }) {
    const added: ArenaMarker = { id: 0, ...marker };
    this.markers.push(added);
    return added;
  }

  private joined(f: LogLine, t: number) {
    const kind = NPCS[f[9]];
    if (!kind) return;
    const at = { x: numberOf(f[17]) || 0, y: numberOf(f[18]) || 0 };
    if (kind === 'GeyserCircle') {
      this.npcs.set(f[2], { kind, ...at });
      return;
    }
    const path = MOVING.has(kind) ? { path: [t, at.x, at.y] } : undefined;
    const marker = this.mark({ kind, start: t, end: Infinity, ...at, ...path });
    this.npcs.set(f[2], { kind, ...at, marker });
    if (kind === 'Bomb') this.happened(t, 'Eruption', WAVE_MS);
    if (kind === 'Feather') this.happened(t, 'Feathers', WAVE_MS);
  }

  private left(id: string, t: number) {
    const marker = this.npcs.get(id)?.marker;
    if (marker) marker.end = t;
    this.npcs.delete(id);
  }

  private moved(id: string, t: number, x: number, y: number) {
    const npc = this.npcs.get(id);
    if (!npc || Number.isNaN(x) || Number.isNaN(y)) return;
    npc.x = x;
    npc.y = y;
    const { path, kind } = npc.marker ?? {};
    if (!path) return;
    const [since = 0, lastX = 0, lastY = 0] = path.slice(-3);
    const interval = kind === 'Feather' ? 500 : 200;
    if (t - since < interval || Math.hypot(x - lastX, y - lastY) < 0.1) return;
    // It stood still until now, or jumped.
    if (t - since > 1500) path.push(t - 200, lastX, lastY);
    path.push(t, x, y);
  }

  private memory(f: LogLine, t: number) {
    this.hasObjects = true;
    const id = f[3];
    if (f[2] === 'Remove') {
      this.left(id, t);
      const object = this.objects.get(id);
      if (object && 'kind' in object) object.end = t;
      else if (object) object.gone = t;
      this.objects.delete(id);
      return;
    }
    const fields: Partial<Record<string, string>> = {};
    for (let i = 4; i < f.length; i += 2) {
      if (f[i]) fields[f[i] ?? ''] = f[i + 1];
    }
    const { PosX, PosY, Type, BNpcID = '' } = fields;
    const npc = this.npcs.get(id);
    if (npc) {
      if (!PosX && !PosY) return;
      this.moved(
        id,
        t,
        numberOf(PosX ?? `${npc.x}`),
        numberOf(PosY ?? `${npc.y}`),
      );
      return;
    }
    const kind = Type === '7' && f[2] === 'Add' && OBJECTS[BNpcID];
    if (!kind) return;
    // Fields that are 0 are left out.
    const at = { x: numberOf(PosX) || 0, y: numberOf(PosY) || 0 };
    if (kind === 'Kit') {
      const kit: Kit = { ...at, from: t };
      this.kits.push(kit);
      this.objects.set(id, kit);
    } else {
      const marker = this.mark({ kind, start: t, end: Infinity, ...at });
      this.objects.set(id, marker);
    }
  }

  private casting(f: LogLine, t: number) {
    const npc = this.npcs.get(f[2]);
    const id = parseInt(f[4], 16) || 0;
    if (!npc || (npc.kind === 'GeyserCircle' && id !== SANDPEARL_SHROUD))
      return;
    const kind = npc.kind === 'GeyserCircle' ? npc.kind : 'Cast';
    const end = t + (Number(f[8]) || 0) * 1000;
    this.moved(f[2], t, numberOf(f[9]), numberOf(f[10]));
    this.mark({ kind, id, start: t, end, x: npc.x, y: npc.y });
  }

  private flipped({ x, y }: Place, t: number) {
    const isKnown = this.markers.some(
      (m) => m.kind === 'Flip' && t - m.start < 1000 && m.x === x && m.y === y,
    );
    if (!isKnown) this.mark({ kind: 'Flip', start: t, end: t + FLIP_MS, x, y });
  }

  private action(f: LogLine, t: number) {
    const id = parseInt(f[4], 16);
    const event = ACTIONS[id];
    if (!event) return;
    const mat = this.npcs.get(f[2]);
    if (id === TATAMI_TWIST && mat) this.flipped(mat, t);
    const effects = effectsOf(f);
    const damage = effects.find(isDamage)?.amount ?? 0;
    const wasHit = {
      all: true,
      damaged: damage > 0,
      statused: effects.some((e) => e.type === STATUS_TARGET),
      nobody: false,
    }[event.who];
    const players = wasHit && isPlayer(f[6]) ? [f[6]] : [];
    if (event.needsHit && !players.length) return;
    const value = event.kind === 'Sabotender' ? damage : 0;
    this.happened(t, event.kind, event.merge, players, value);
  }

  private gained(f: LogLine, t: number) {
    const { status, tgt, stacks } = statusOf(f);
    if (!isPlayer(tgt)) return;
    if (status === HEAT_WAVE) this.happened(t, 'HeatWave', HEAT_WAVE_MS);
    if (status !== HARDCORE) return;
    if (stacks > (this.hardcore.get(tgt) ?? 0))
      this.happened(t, 'BombCore', 0, [tgt], stacks);
    this.hardcore.set(tgt, stacks);
  }

  protected line(f: LogLine, t: number) {
    this.last = t;
    switch (f[0]) {
      case '03': {
        this.joined(f, t);
        return;
      }
      case '04': {
        this.left(f[2], t);
        return;
      }
      case '20': {
        this.casting(f, t);
        return;
      }
      case '21':
      case '22': {
        this.action(f, t);
        return;
      }
      case '26': {
        this.gained(f, t);
        return;
      }
      case '30':
        if (statusOf(f).status === HARDCORE)
          this.hardcore.delete(statusOf(f).tgt);
        return undefined;
      case '261': {
        this.memory(f, t);
        return;
      }
      case '270':
      case '271': {
        this.moved(f[2], t, numberOf(f[6]), numberOf(f[7]));
        return;
      }
      default:
        return undefined;
    }
  }

  private pickups(near: ReturnType<typeof nearby>) {
    return this.kits.flatMap((kit): KitPickup[] => {
      if (kit.gone === undefined) return [];
      const next = this.kits.find(
        (k) => k.x === kit.x && k.y === kit.y && k.from > kit.from,
      );
      const t = next ? next.from - KIT_MS : kit.gone - KIT_TAKEN_MS;
      const taker = near(kit, t, KIT_REACH)
        .map((n) => ({
          ...n,
          far: n.far - (wasHealed(n.actor, n.rel) ? KIT_REACH : 0),
        }))
        .sort((a, b) => a.far - b.far)[0];
      return taker
        ? [{ t, player: taker.actor.id, x: taker.x, y: taker.y }]
        : [];
    });
  }

  /** The log doesn't say who took something, so it's who was there. */
  result(replay: Replay | null): ArenaLog {
    const near = nearby(replay);
    const markers = this.markers.map((m): ArenaMarker => {
      const marker = { ...m, end: Math.min(m.end, this.last) };
      if (m.kind !== 'Gold' || m.end === Infinity) return marker;
      const taker = near(m, m.end - TAKEN_MS, GOLD_REACH)[0]?.actor.id;
      return taker ? { ...marker, player: taker } : marker;
    });
    return {
      events: this.events,
      markers,
      ...(this.hasObjects && { pickups: this.pickups(near) }),
      specials: this.events.flatMap(({ kind, t }) => {
        const after = AFTER_COUNTDOWN[kind];
        return after === undefined ? [] : [t - after];
      }),
    };
  }
}

/** Where they were, going in a straight line between two samples. */
const placeAt = ({ pos }: ReplayActor, t: number): Place | undefined => {
  let i = 0;
  while (i + 5 < pos.length && (pos[i + 5] ?? 0) <= t) i += 5;
  const [from = 0, x, y, , , to = 0, toX = 0, toY = 0] = pos.slice(i, i + 8);
  if (x === undefined || y === undefined) return undefined;
  const isNext = pos.length > i + 5 && to - from < 1500 && t > from;
  const k = isNext ? (t - from) / (to - from) : 0;
  return { x: x + (toX - x) * k, y: y + (toY - y) * k };
};

/** Adds where it was. */
export const pickupsAt = (
  replay: Replay | null,
  taken: { t: number; player: string }[],
) =>
  taken.flatMap(({ t, player }): KitPickup[] => {
    const actor = replay?.actors.find(({ id }) => id === player);
    const at = actor && placeAt(actor, t - (replay?.t0 ?? 0));
    return at ? [{ t, player, ...at }] : [];
  });

/** A kit heals 30,000, or as much as is missing. */
const wasHealed = ({ vit }: ReplayActor, t: number) => {
  for (let i = 4; i < vit.length; i += 4) {
    const [at = 0, hp = 0, max = 0] = vit.slice(i, i + 3);
    if (at > t + 700) return false;
    const healed = hp - (vit[i - 3] ?? 0);
    if (at > t - 400 && healed > 0 && (hp >= max || healed >= KIT_HEAL * 0.9))
      return true;
  }
  return false;
};

/** The players within reach, nearest first. */
const nearby =
  (replay: Replay | null) => (to: Place, t: number, reach: number) => {
    const rel = t - (replay?.t0 ?? 0);
    return (replay?.actors ?? [])
      .flatMap((actor) => {
        const at = actor.kind === 'player' ? placeAt(actor, rel) : undefined;
        if (!at) return [];
        const far = Math.hypot(at.x - to.x, at.y - to.y);
        return far <= reach ? [{ actor, rel, far, ...at }] : [];
      })
      .sort((a, b) => a.far - b.far);
  };
