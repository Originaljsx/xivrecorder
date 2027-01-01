/**
 * Limit breaks and the other actions that leave a circle on the ground. Times
 * are ms and distances are yalms.
 */
import type { ReplayEvent } from '../types';
import { getSettings } from '../stats/settings';
import type { Actor } from './model';
import { positionAt } from './track';

type CircleInfo = {
  id: number;
  name: string;
  tip: string;
  model: string;
  /** What the caster has while it's up. */
  status: number;
  radius: number;
  ms: number;
  /** The model fills the circle, so it only needs its edge. */
  isFilled: boolean;
  isLimitBreak: boolean;
};

const MESOTES = {
  id: 29266,
  name: 'Mesotes',
  tip: "Mesotes: the sage's party takes no damage inside, except from enemies with Lype. Enemies inside get Lype, damage over time. The sage can move it once.",
  // It's orange for enemies in the game, but always blue here.
  model: 'mesotesfx',
  status: 3118,
  radius: 5,
  ms: 15_100,
  isFilled: true,
  isLimitBreak: true,
};
const MOVED_MESOTES = { ...MESOTES, id: 29267 };

const CIRCLES: CircleInfo[] = [
  MESOTES,
  MOVED_MESOTES,
  {
    id: 39215,
    name: 'Chocobastion',
    tip: "Chocobastion: the pictomancer's party takes 25% less damage and gets 25% more from healing inside.",
    model: 'chocobastion',
    status: 4116,
    radius: 8,
    ms: 15_100,
    isFilled: false,
    isLimitBreak: true,
  },
  {
    id: 29237,
    name: 'Seraph',
    tip: "Seraph: the scholar's party gets 10% more from healing actions inside. Seraph also casts Seraphic Veil on party members within 30 yalms.",
    model: 'seraph',
    status: 3095,
    radius: 15,
    ms: 18_900,
    isFilled: false,
    isLimitBreak: false,
  },
  {
    id: 29412,
    name: 'Bishop',
    tip: "Bishop Autoturret: about every 2 seconds it hits enemies inside and gives the machinist's party members inside a barrier.",
    model: 'bishop',
    status: 3155,
    radius: 5,
    ms: 9450,
    isFilled: false,
    isLimitBreak: false,
  },
  {
    id: 29514,
    name: 'Doton',
    tip: 'Doton: damages enemies who enter. The ninja takes 15% less damage inside.',
    model: 'doton',
    status: 3187,
    radius: 5,
    ms: 10_100,
    isFilled: true,
    isLimitBreak: false,
  },
  {
    id: 29094,
    name: 'Salted Earth',
    tip: 'Salted Earth: damage over time to enemies inside. The dark knight recovers HP and takes 20% less damage inside. Salt and Darkness hits and binds enemies in it.',
    model: 'saltbluefx',
    status: 3036,
    radius: 5,
    ms: 10_100,
    isFilled: true,
    isLimitBreak: false,
  },
];

export type LimitCircle = CircleInfo & {
  by: Actor;
  x: number;
  y: number;
  start: number;
  end: number;
};

/**
 * Each use is logged twice, and the circle appears with the second line: Salted
 * Earth 0.4s later, Bishop 0.6s, Mesotes 0.9s, Seraph 1.2s, Chocobastion 2.1s.
 */
const PAIR_MS = 5000;

export const limitCirclesOf = (
  events: ReplayEvent[],
  actors: Actor[],
): LimitCircle[] => {
  const circles: LimitCircle[] = [];
  const used = new Map<string, number>();
  events.forEach((e) => {
    if (e.k !== 'p') return;
    const by = actors[e.s];
    const info = CIRCLES.find(({ id }) => id === e.id);
    if (!by || !info) return;
    const key = `${e.s} ${e.id}`;
    const first = used.get(key) ?? -Infinity;
    if (e.t - first > PAIR_MS) {
      used.set(key, e.t);
      return;
    }
    used.delete(key);

    const own = by.statuses.filter((s) => s.id === info.status);
    const isOn = own.some((s) => s.from <= e.t && s.to > e.t);
    // Losing the status before it takes effect ends it. Chocobastion's is
    // granted again at that point.
    if (!isOn && own.some((s) => s.to >= first && s.to <= e.t)) return;
    let start = e.t;
    if (info === MOVED_MESOTES) {
      const moved = circles.find(
        (c) => c.by === by && c.id === MESOTES.id && e.t < c.start + c.ms,
      );
      // Moving it right as it expires does nothing.
      if (!isOn && !(moved && moved.end > e.t)) return;
      if (moved) {
        start = moved.start;
        moved.end = Math.min(moved.end, e.t);
      }
    }
    // Ends early if the caster loses the status, e.g. on death.
    const latest = start + info.ms;
    const ends = own
      .filter((s) => s.from < latest && s.to > e.t)
      .map((s) => s.to);
    const isEnemySalt =
      info.model === 'saltbluefx' &&
      by.color === getSettings().colors.enemyTeam;
    circles.push({
      ...info,
      model: isEnemySalt ? 'saltredfx' : info.model,
      by,
      x: e.x,
      y: e.y,
      start: e.t,
      end: Math.min(latest, ends.length ? Math.max(...ends) : Infinity),
    });
  });
  // Largest first, so small ones stay visible.
  return circles.sort((a, b) => b.radius - a.radius);
};

type Effect = {
  /** Of the action. Two effects can have the same. */
  id: number;
  name: string;
  model: string;
  ms: number;
  /** Starts this long after the action. */
  after?: number;
  /** Who it's on, if not the player: the target, or the summoned pet. */
  on?: 'target' | 'pet';
  /** Stops moving with them this long after the action. */
  lands?: number;
  /** Points the way the player faces once it lands. */
  turns?: true;
  /** Ends early with this action. */
  until?: number;
  /** Shown until everyone in it is hit. */
  range?: { radius: number; ms: number; tip: string };
};

const TERMINAL_TRIGGER = 29131;
/** Demi-Bahamut and Demi-Phoenix use theirs a second after they're summoned. */
const PET_DELAY_MS = 1000;
/** Same as on the website. */
const EFFECTS: Effect[] = [
  { id: 29069, name: 'Phalanx', model: 'phalanx', ms: 3000 },
  {
    id: 29083,
    name: 'Primal Scream',
    model: 'primalscream',
    ms: 2300,
    lands: 1160,
    turns: true,
  },
  {
    id: 29097,
    name: 'Eventide',
    model: 'eventide',
    ms: 3900,
    lands: 1070,
    turns: true,
  },
  {
    id: 29130,
    name: 'Relentless Rush',
    model: 'relentlessrush',
    ms: 4000,
    until: TERMINAL_TRIGGER,
    range: {
      radius: 6,
      ms: 4000,
      tip: 'Relentless Rush: keeps hitting enemies inside, and each hit makes them take 5% more damage, up to 25%. The gunbreaker takes 25% less.',
    },
  },
  {
    id: TERMINAL_TRIGGER,
    name: 'Terminal Trigger',
    model: 'terminaltrigger',
    ms: 2650,
    range: {
      radius: 6,
      ms: 1300,
      tip: 'Terminal Trigger: hits enemies inside at the end of Relentless Rush.',
    },
  },
  {
    id: 29230,
    name: 'Afflatus Purgation',
    model: 'purgation',
    ms: 3400,
    lands: 890,
    turns: true,
  },
  {
    id: 29255,
    name: 'Celestial River',
    model: 'celestialriver',
    ms: 5500,
    lands: 1150,
    range: {
      radius: 15,
      ms: 2500,
      tip: 'Celestial River: allies inside deal and heal 30% more, and enemies inside deal 30% less. It fades over 15 seconds.',
    },
  },
  { id: 29401, name: 'Final Fantasia', model: 'finalfantasia', ms: 3850 },
  {
    id: 29415,
    name: "Marksman's Spite",
    model: 'marksmansspite',
    ms: 3650,
    on: 'target',
  },
  {
    id: 29432,
    name: 'Contradance',
    model: 'contradance',
    ms: 3500,
    range: {
      radius: 15,
      ms: 2150,
      tip: 'Contradance: seduces enemies inside for 2 seconds once the dance ends. Damage from the dancer adds 2 more, once.',
    },
  },
  {
    id: 29485,
    name: 'Meteodrive',
    model: 'meteodrive',
    ms: 3650,
    on: 'target',
  },
  // The dragoon still moves for about this long after the action.
  { id: 29497, name: 'Sky High', model: 'skyhigh', ms: 2000, lands: 200 },
  {
    id: 29498,
    name: 'Sky Shatter',
    model: 'skyshatter',
    ms: 2750,
    lands: 200,
    range: {
      radius: 10,
      ms: 1200,
      tip: 'Sky Shatter: hits enemies inside, for double within 5 yalms. The dragoon gets a barrier.',
    },
  },
  {
    id: 29515,
    name: 'Seiton Tenchu',
    model: 'seitontenchu',
    ms: 2300,
    on: 'target',
  },
  {
    id: 29516,
    name: 'Seiton Tenchu',
    model: 'seitontenchu',
    ms: 2300,
    on: 'target',
  },
  {
    id: 29537,
    name: 'Zantetsuken',
    model: 'zantetsuken',
    ms: 3500,
    on: 'target',
  },
  {
    id: 29553,
    name: 'Tenebrae Lemurum',
    model: 'tenebraelemurum',
    ms: 4600,
    lands: 620,
    range: {
      radius: 10,
      ms: 2000,
      tip: 'Tenebrae Lemurum: enemies inside get Hysteria for 2 seconds.',
    },
  },
  { id: 29662, name: 'Soul Resonance', model: 'soulresonance', ms: 3000 },
  { id: 29673, name: 'Summon Bahamut', model: 'bahamut', ms: 4450 },
  {
    id: 29673,
    name: 'Megaflare',
    model: 'megaflare',
    ms: 4000,
    after: PET_DELAY_MS,
    on: 'pet',
    range: {
      radius: 15,
      ms: 2150,
      tip: 'Megaflare: Demi-Bahamut hits enemies inside for 20,000.',
    },
  },
  { id: 29678, name: 'Summon Phoenix', model: 'phoenix', ms: 2400 },
  {
    id: 29678,
    name: 'Everlasting Flight',
    model: 'everlastingflight',
    ms: 4000,
    after: PET_DELAY_MS,
    on: 'pet',
    range: {
      radius: 15,
      ms: 2150,
      tip: 'Everlasting Flight: Demi-Phoenix heals allies inside over 18 seconds, with a larger heal once they fall below 25% HP.',
    },
  },
  {
    id: 39190,
    name: 'World-swallower',
    model: 'worldswallower',
    ms: 1650,
    on: 'target',
  },
  {
    id: 41498,
    name: 'Southern Cross',
    model: 'southerncross',
    ms: 3000,
    on: 'target',
    lands: 930,
    turns: true,
  },
  { id: 41502, name: 'Seraphism', model: 'seraphism', ms: 3350 },
];

export type LimitUse = Effect & {
  by: Actor;
  target: Actor;
  /** Where the pet is. */
  pet: { x: number; y: number } | undefined;
  start: number;
  end: number;
  /** When it stops moving. */
  landed: number;
};

/** When the player is knocked out after `t`. */
const endOf = (deaths: EventOf<'d'>[], { index }: Actor, t: number) =>
  deaths.find((d) => d.s === index && d.t > t)?.t ?? Infinity;

type EventOf<K extends ReplayEvent['k']> = Extract<ReplayEvent, { k: K }>;

export const limitUsesOf = (
  events: ReplayEvent[],
  actors: Actor[],
  deaths: EventOf<'d'>[],
): LimitUse[] => {
  const last = new Map<string, number>();
  return events.flatMap((e) => {
    const by = e.k === 'a' && actors[e.s];
    const effects = by ? EFFECTS.filter(({ id }) => id === e.id) : [];
    if (!by || effects.length === 0) return [];
    const key = `${e.s} ${e.id}`;
    // Logged again when it hits, up to 2.2s later.
    if (e.t - (last.get(key) ?? -Infinity) < PAIR_MS) return [];
    last.set(key, e.t);
    const pet = events.find(
      (p): p is EventOf<'p'> =>
        p.k === 'p' && p.s === e.s && p.id === e.id && Math.abs(p.t - e.t) < 50,
    );
    return effects.map((effect) => {
      const { ms, after = 0, on, lands = Infinity, until } = effect;
      const start = e.t + after;
      const landed = on === 'pet' ? start : start + lands;
      const next = events.find(
        (u) => u.k === 'a' && u.id === until && u.s === e.s && u.t >= e.t,
      );
      const knockout = on ? Infinity : endOf(deaths, by, start);
      const target = on === 'target' ? actors[e.g[0]?.[0] ?? e.s] : by;
      return {
        ...effect,
        by,
        target: target ?? by,
        pet: on === 'pet' ? pet : undefined,
        start,
        end: Math.min(
          start + ms,
          next?.t ?? Infinity,
          knockout <= landed ? knockout : Infinity,
        ),
        landed,
      };
    });
  });
};

/** Where to draw it, and which way it points. */
export const placeLimitUse = (use: LimitUse, t: number) => {
  const at = positionAt(use.target.track, Math.min(t, use.landed));
  const facing = use.turns && positionAt(use.by.track, use.landed);
  return at && { ...at, ...use.pet, turn: facing ? facing.h : 0 };
};
