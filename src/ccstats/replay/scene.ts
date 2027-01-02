/** What's on the ground at a moment, for both views. Distances are yalms. */
import { shortName } from '../stats/match';
import { t as tr } from '../lang';
import {
  BOMB,
  FEATHER_MS,
  ON_TOP,
  GEYSER,
  SANDPITS,
  TRICK_FLOOR,
  isHeatWave,
  showsCaster,
  type ArenaCast,
  type ArenaMarker,
} from './arena';
import { KIT_SPAWN_MS, kitCooldown } from './kits';
import { placeLimitUse } from './limitBreaks';
import { matchClock, type ReplayModel } from './model';
import type { ViewOptions } from './options';
import { headingAt, pathAt } from './track';

type Label = { text: string; color: string };

type Base = {
  x: number;
  y: number;
  /** Shown under the mouse. */
  tip?: string | undefined;
};

/** `fill` and `edge` are opacities. */
type Circle = Base & {
  kind: 'circle';
  radius: number;
  color: string;
  fill: number;
  edge: number;
  /** Above it. */
  label?: string;
  /** Not filled if this model is here. Its edge is drawn over it. */
  filledBy?: string;
  /** With a thick edge, to tell the teams apart. */
  isThick?: boolean;
};
type Square = Base & {
  kind: 'square';
  half: number;
  color: string;
  fill: number;
  edge: number;
};
/** Through the whole arena. */
type Cross = Base & {
  kind: 'cross';
  half: number;
  color: string;
  fill: number;
};
/** An animation. */
export type Effect = Base & {
  kind: 'effect';
  model: string;
  /** Yalms above sea level. On the ground if it's not set. */
  z?: number;
  seconds: number;
  turn: number;
};
export type Thing = Base & {
  kind: 'thing';
  model: string;
  turn: number;
  /** Drawn as a dot without its model. */
  color: string;
  isSmall: boolean;
  /** On it. */
  text?: string | undefined;
  /** Above it. */
  holder?: Label | undefined;
  /** Creatures and robots only, which are taller than a player. */
  name?: string;
};
type CastBar = Base & {
  kind: 'cast';
  by: string;
  text: string;
  /** 0-1 */
  progress: number;
  /** The antlion has two casts at once. */
  isSecond: boolean;
};
type KitItem = Base & {
  kind: 'kit';
  /** Whole seconds, 0 if it's up. */
  left: number;
  taker: Label | undefined;
};
type Text = Base & Label & { kind: 'text' };

export type Item =
  | Circle
  | Square
  | Cross
  | Effect
  | Thing
  | CastBar
  | KitItem
  | Text;
export type ItemOf<K extends Item['kind']> = Extract<Item, { kind: K }>;

const RED = '#e0453c';
const GREEN = '#50d050';
const ORANGE = '#ffa030';
const BLUE = '#40c0ff';
const PURPLE = '#804080';

/** How long to show who took a kit or a pile of gold. */
const TAKER_MS = 5000;
/** Things stay a little longer than they're there. */
const LINGER_MS = 300;

const wholeSeconds = (ms: number) => String(Math.ceil(ms / 1000));

const thing = (
  model: string,
  at: { x: number; y: number },
  color: string,
  tip: string,
  extra: Partial<Thing> = {},
): Thing => ({
  kind: 'thing',
  model,
  x: at.x,
  y: at.y,
  color,
  tip,
  turn: 0,
  isSmall: false,
  ...extra,
});

/** Same text as in the plugin. */
const CREATURE_TIPS = {
  Antlion:
    'Red Sands Antlion\nDrags all players in range deep into the nest, rendering them immobile before erupting from the sands to deal massive damage.',
  Sabotender:
    'Sabotender\nUnleashes 100,000 Needles upon all players in range. As the needles are split between affected players, the damage dealt to each player will change accordingly.',
  Acutender:
    'Acutender\nUnleashes Therapeutic Needles upon all players in range, granting them a barrier effect. As the needles are split between affected players, the strength of the barrier granted to each player will change accordingly.',
  Yojimbo:
    'Clockwork Yojimbo\nObliterates its surroundings with strong physical damage upon arriving in the vicinity of the centerpoint, checkpoints, and goals.',
  Onmyoji:
    'Clockwork Onmyoji\nThose unfortunate enough to meet its gaze will be greatly shrunk in size and suffer the following effects:\nSlower movement and lower inflicted damage.\nIncreased damage taken.',
};

const bombAt = (m: ArenaMarker, t: number): Item[] => {
  const fuse = m.start + BOMB.fuseMs - t;
  const impact = m.start + BOMB.impactMs - t;
  const at = { x: m.x, y: m.y, color: ORANGE };
  const items: Item[] = [];
  if (impact > -400)
    items.push({
      ...at,
      kind: 'circle',
      radius: BOMB.radius,
      fill: impact > 0 ? 0.25 : 0.65,
      edge: 0.75,
    });
  if (fuse > -600) {
    // Faint until the game shows the telegraph.
    const warning = fuse > BOMB.telegraphMs ? 0.12 : 0.3;
    const fill = fuse > 0 ? warning : 0.7;
    items.push({ ...at, kind: 'cross', half: BOMB.lineHalf, fill });
  }
  if (fuse > 0)
    items.push(
      thing(
        'bomb',
        m,
        '#c02020',
        'Eruption\nThe Volcanic Heart periodically erupts, scattering self-destructing bombs across the field. Those who fail to avoid their explosive radii will take damage.',
        { text: wholeSeconds(fuse) },
      ),
    );
  return items;
};

const healingCircleAt = (m: ArenaMarker, t: number): Item[] => {
  const heals = m.end + GEYSER.healMs;
  if (t > heals + GEYSER.flashMs) return [];
  // It fills up, then flashes on heal.
  const full = Math.min(1, (t - m.start) / Math.max(1, heals - m.start));
  const circle = { kind: 'circle', x: m.x, y: m.y, color: BLUE } as const;
  return [
    {
      ...circle,
      radius: Math.max(0.01, GEYSER.radius * full),
      ...(full < 1
        ? { fill: 0.4, edge: 0 }
        : { fill: 0.75, edge: 0, color: '#a0e0ff' }),
    },
    {
      ...circle,
      radius: GEYSER.radius,
      fill: 0,
      edge: 1,
      tip: 'Sandpearl shroud\nPlayers standing in one of the small circular indicators on the ground will be granted HP recovery and a boost to the limit gauge.',
    },
  ];
};

const flipAt = (m: ArenaMarker, t: number): Item[] => {
  const square = {
    kind: 'square',
    x: m.x,
    y: m.y,
    half: TRICK_FLOOR.half,
  } as const;
  // Purple before the flip, then red.
  if (t < m.start) return [{ ...square, color: '#a030e0', fill: 0.7, edge: 0 }];
  const left = Math.max(0, (m.end - t) / Math.max(1, m.end - m.start));
  return [{ ...square, color: '#e02020', fill: 0.15 + 0.7 * left, edge: 1 }];
};

const featherAt = (m: ArenaMarker, t: number): Item[] => {
  // Matches from the plugin can be without a path.
  if (!m.path) return [];
  const launch = m.start + FEATHER_MS - t;
  const { holder } = m;
  return [
    thing(
      'feather',
      pathAt(m, t),
      '#303030',
      'Black chocobo feather\nGrants players the following:\nA soft landing, nullifying the typical damage taken from turbulence.\nAn effect increasing attack speed and movement speed for a short time.\nA boost to the limit gauge.',
      launch > 0
        ? { text: wholeSeconds(launch) }
        : {
            holder: holder && {
              text: shortName(holder.name),
              color: holder.color,
            },
          },
    ),
  ];
};

const goldAt = (m: ArenaMarker, t: number): Item[] => {
  if (t <= m.end)
    return [
      thing(
        'gold',
        m,
        '#f0d830',
        'Pile of gold\nPlayers who get their hands on a pile of gold will enjoy a boost to the limit gauge.',
        {
          isSmall: true,
        },
      ),
    ];
  if (!m.holder || t >= m.end + TAKER_MS) return [];
  const { name, color } = m.holder;
  const text = shortName(name);
  return [{ kind: 'text', x: m.x, y: m.y, text, color }];
};

const markerAt = (m: ArenaMarker, t: number): Item[] => {
  const lead = m.kind === 'Flip' ? TRICK_FLOOR.warningMs : 0;
  if (t < m.start - lead) return [];
  if (m.kind === 'GeyserCircle') return healingCircleAt(m, t);
  if (m.kind === 'Gold') return goldAt(m, t);
  if (t > m.end + LINGER_MS) return [];
  switch (m.kind) {
    case 'Bomb':
      return bombAt(m, t);
    case 'TrickFloor':
      return [
        {
          kind: 'square',
          x: m.x,
          y: m.y,
          half: TRICK_FLOOR.half,
          color: '#e8e0c8',
          fill: 0.06,
          edge: 0.45,
          tip: 'Trick floor\nStanding upon a trick floor for too long will trigger a Tatami Twist, launching the unwitting loiterer into the air and inflicting damage.',
        },
      ];
    case 'Flip':
      return flipAt(m, t);
    case 'Feather':
      return featherAt(m, t);
    case 'BombOrb':
      return [
        thing(
          'bomborb',
          pathAt(m, t),
          ORANGE,
          'Bomb core\nGrants those who acquire it the following:\nAn effect increasing damage dealt for a short time. Stacks up to 10 times.\nA boost to the limit gauge.',
          { isSmall: true },
        ),
      ];
    case 'SwiftOrb':
      return [
        thing(
          'swiftorb',
          pathAt(m, t),
          GREEN,
          'Swift Sprint\nGreatly increases player movement speed.',
          {
            isSmall: true,
          },
        ),
      ];
    case 'Tornado':
      return [
        thing(
          'tornado',
          pathAt(m, t),
          '#c0c0c0',
          'Twister\nStumbling into these twisters will result in damage and knockback.',
          {
            turn: (-t / 1000) * 6,
          },
        ),
      ];
    case 'Yojimbo':
    case 'Onmyoji': {
      const at = pathAt(m, t);
      // Hidden until they start moving.
      if (Math.hypot(at.x - m.x, at.y - m.y) < 3) return [];
      const name = m.kind;
      return [
        thing(name.toLowerCase(), at, PURPLE, CREATURE_TIPS[name], {
          turn: headingAt(m, t),
          name,
        }),
      ];
    }
    default:
      return [];
  }
};

const castAt = (cast: ArenaCast, t: number): Item[] => {
  const { x, y, by, name, radius, start, end } = cast;
  if (t < start || t > end) return [];
  const items: Item[] = [];
  if (radius > 0) {
    const color = by === 'Acutender' ? GREEN : RED;
    items.push({ kind: 'circle', x, y, radius, color, fill: 0.17, edge: 0.8 });
  }
  if (showsCaster(cast, t))
    items.push(
      thing(by.toLowerCase(), cast, PURPLE, CREATURE_TIPS[by], {
        name: by,
      }),
    );
  items.push({
    kind: 'cast',
    x,
    y,
    by: by.toLowerCase(),
    text: `${tr(name)} ${((end - t) / 1000).toFixed(1)}s`,
    progress: (t - start) / Math.max(1, end - start),
    isSecond: name === 'Devour',
  });
  return items;
};

const kitsAt = (model: ReplayModel, t: number): Item[] =>
  (model.kits ?? []).map((kit) => {
    const cooldown = kitCooldown(kit, t);
    const isJustTaken = kit.pickups.some((p) => p.t <= t && t - p.t < TAKER_MS);
    const taker = model.actors.find((a) => a.name === cooldown?.by);
    const visits = kit.pickups.map(
      (p) => `${matchClock(model, p.t)} ${p.name}`,
    );
    return {
      kind: 'kit',
      x: kit.x,
      y: kit.y,
      left: Math.ceil(cooldown?.seconds ?? 0),
      taker:
        cooldown && isJustTaken
          ? { text: shortName(cooldown.by), color: taker?.color ?? '#ffffff' }
          : undefined,
      tip: [
        tr('Medicine kit'),
        ...(visits.length ? visits : [tr('Nobody took this one.')]),
      ].join('\n'),
    };
  });

const isOnTop = ({ kind }: ArenaMarker) => ON_TOP.includes(kind);

/** Limit breaks and abilities, from the lowest up. */
const actionsAt = (
  model: ReplayModel,
  t: number,
  { lbs, abilities }: ViewOptions,
): Item[] => {
  const items = [
    ...model.limitCircles
      .filter((c) => (c.isLimitBreak ? lbs : abilities))
      .filter((c) => t >= c.start && t < c.end)
      .flatMap((c): Item[] => [
        {
          kind: 'effect',
          x: c.x,
          y: c.y,
          model: c.model,
          seconds: (t - c.start) / 1000,
          turn: 0,
        },
        {
          kind: 'circle',
          x: c.x,
          y: c.y,
          radius: c.radius,
          color: c.by.color,
          fill: 0.28,
          edge: 1,
          label: `${tr(c.name)} ${Math.ceil((c.end - t) / 1000)}s`,
          tip: c.tip,
          ...(c.isFilled && { filledBy: c.model }),
          isThick: c.name === 'Mesotes',
        },
      ]),
    ...model.limitUses.flatMap((use): Item[] => {
      const at =
        lbs && t >= use.start && t < use.end
          ? placeLimitUse(use, t)
          : undefined;
      if (!at) return [];
      const { x, y, z, turn } = at;
      const seconds = (t - use.start) / 1000;
      const effect = {
        kind: 'effect',
        x,
        y,
        z,
        turn,
        model: use.model,
      } as const;
      const { range } = use;
      if (!range || t >= use.start + range.ms) return [{ ...effect, seconds }];
      return [
        { ...effect, seconds },
        {
          kind: 'circle',
          x,
          y,
          radius: range.radius,
          color: use.by.color,
          fill: 0.28,
          edge: 1,
          label: tr(use.name),
          tip: range.tip,
          filledBy: use.model,
        },
      ];
    }),
  ];
  // All edges go over all fills.
  return [
    ...items.map((i) =>
      i.kind === 'circle' ? { ...i, edge: 0, label: '' } : i,
    ),
    ...items.flatMap((i) => (i.kind === 'circle' ? [{ ...i, fill: 0 }] : [])),
  ];
};

/** From the lowest up. */
export const itemsAt = (
  model: ReplayModel,
  t: number,
  options: ViewOptions,
): Item[] => {
  const { markers, casts } = model.arena;
  const items = actionsAt(model, t, options);
  if (options.arena) {
    if (isHeatWave(model.arena, t))
      items.push(
        ...SANDPITS.flatMap((at): Item[] => [
          thing('geyser', at, RED, ''),
          {
            kind: 'circle',
            ...at,
            radius: GEYSER.radius,
            color: RED,
            fill: 0.3,
            edge: 1,
            tip: 'Geyser\nThe force of the geyser will deal damage to and knock back any who approach its center.',
          },
        ]),
      );
    items.push(...casts.flatMap((cast) => castAt(cast, t)));
    items.push(
      ...markers.filter((m) => !isOnTop(m)).flatMap((m) => markerAt(m, t)),
    );
  }
  if (options.kits && t >= model.start + KIT_SPAWN_MS)
    items.push(...kitsAt(model, t));
  if (options.arena)
    items.push(...markers.filter(isOnTop).flatMap((m) => markerAt(m, t)));
  return items;
};

/** `least` is the radius of what has no size of its own. */
export const isOn = (item: Item, dx: number, dy: number, least: number) => {
  if (item.kind === 'square')
    return Math.max(Math.abs(dx), Math.abs(dy)) <= item.half;
  const radius = item.kind === 'circle' ? item.radius : 0;
  return Math.hypot(dx, dy) <= Math.max(radius, least);
};

/** Every model it may need. */
export const modelNames = ({ arena, limitCircles, limitUses }: ReplayModel) => {
  const flat = ['Flip', 'TrickFloor', 'GeyserCircle'];
  return [
    ...new Set([
      'crystal',
      ...arena.casts.map((c) => c.by.toLowerCase()),
      ...arena.markers
        .filter((m) => !flat.includes(m.kind))
        .map((m) => m.kind.toLowerCase()),
      ...(arena.heatWaves.length ? ['geyser'] : []),
      ...limitCircles.map((c) => c.model),
      ...limitUses.map((u) => u.model),
    ]),
  ];
};
