/** The icons over a player: buffs, crowd control and what raises damage. */
import type { Actor, ReplayModel, Status } from './model';
import { spansAt } from './track';

type IconInfo = {
  id: number;
  name: string;
  icon: number;
  tip: string;
  /** For the ones that only start counting down after their animation. */
  seconds?: number;
};

const GUARD = 3054;
const HALVED_GUARD = 3673;
const PAEAN = 3143;
const WARDENS_GRACE = 2178;
const MIRACLE_OF_NATURE = 3085;
const CELESTIAL_RIVER = 3105;
/** From the bomb orbs on Volcanic Heart. */
const HARDCORE = 2994;

const GUARD_TIP =
  'Damage taken is reduced. All Stun, Heavy, Bind, Silence, Half-asleep, Sleep, Deep Freeze, knockback, and draw-in effects are nullified. Movement speed is reduced.';
const NO_AILMENTS_TIP =
  'Nullifying status afflictions that can be removed by Purify';
const TAKES_MORE = 'Damage taken is increased.';
const DEALS_MORE = 'Damage dealt is increased.';
const HEALS_MORE =
  'Damage dealt and potency of HP restoration actions are increased.';

const MIRACLE: IconInfo = {
  id: MIRACLE_OF_NATURE,
  name: 'Miracle of Nature',
  icon: 214979,
  tip: 'Transfiguration magicks have changed your form. Unable to execute actions and damage taken is increased.',
};

/** All of these are in the order they're shown. */
const STATUSES: IconInfo[] = [
  { id: GUARD, name: 'Guard', icon: 214890, tip: GUARD_TIP },
  { id: HALVED_GUARD, name: 'Guard, halved', icon: 214715, tip: GUARD_TIP },
  {
    id: 1302,
    name: 'Hallowed Ground',
    icon: 212504,
    seconds: 10,
    tip: 'Impervious to most attacks.',
  },
  {
    id: 3039,
    name: 'Undead Redemption',
    icon: 213124,
    seconds: 10,
    tip: 'Most attacks cannot reduce your HP to less than 1. HP is restored with each weaponskill successfully delivered.',
  },
  {
    id: 1240,
    name: 'Chiten',
    icon: 214820,
    seconds: 4,
    tip: 'Damage taken is reduced while countering attacks.',
  },
  {
    id: 4096,
    name: 'Snake Scales',
    icon: 214992,
    tip: 'Though unable to move, damage taken is reduced. All Stun, Heavy, Bind, Silence, Half-asleep, Sleep, Deep Freeze, knockback, and draw-in effects are nullified.',
  },
  {
    id: 3119,
    name: 'Mesotes',
    icon: 214911,
    tip: 'Negating all damage from enemies not under the effect of Lype.',
  },
  {
    id: 3120,
    name: 'Lype',
    icon: 214912,
    tip: 'Sustaining damage over time. Can damage enemies with Mesotes.',
  },
  {
    id: 1301,
    name: 'Guardian',
    icon: 212502,
    tip: 'Under the protection of a party member.',
  },
  {
    id: PAEAN,
    name: "The Warden's Paean",
    icon: 212611,
    tip: `${NO_AILMENTS_TIP}.`,
  },
  {
    id: WARDENS_GRACE,
    name: "Warden's Grace",
    icon: 212618,
    tip: 'Damage taken is reduced while HP recovered via healing actions is increased. Movement speed is also increased.',
  },
  {
    id: 3248,
    name: 'Resilience',
    icon: 214891,
    tip: `${NO_AILMENTS_TIP}, as well as knockback and draw-in effects.`,
  },
  {
    id: 3191,
    name: 'Death Link',
    icon: 214944,
    tip: 'Grants the ninja who applied this effect Unsealed Seiton Tenchu if defeated before effect expires.',
  },
  { id: 1343, name: 'Stun', icon: 215004, tip: 'Unable to execute actions.' },
  {
    id: 1347,
    name: 'Silence',
    icon: 215005,
    tip: 'A stifling magic is preventing the use of any actions.',
  },
  {
    id: 3219,
    name: 'Deep Freeze',
    icon: 215637,
    tip: 'Frozen solid and unable to execute actions.',
  },
  MIRACLE,
  {
    id: 3023,
    name: 'Hysteria',
    icon: 215552,
    tip: 'Unable to act on your own free will.',
  },
  {
    id: 3024,
    name: 'Seduced',
    icon: 214889,
    tip: 'Enthralled by an irresistible force and unable to act of your own volition.',
  },
  {
    id: 3174,
    name: 'Meteodrive',
    icon: 214933,
    tip: 'Unable to move or execute actions.',
  },
  { id: 1345, name: 'Bind', icon: 215003, tip: 'Unable to move.' },
  { id: 1344, name: 'Heavy', icon: 215002, tip: 'Movement speed is reduced.' },
];

/** Raise the damage a player takes. */
export const VULNS: IconInfo[] = [
  MIRACLE,
  { id: 3154, name: 'Chain Saw', icon: 214923, tip: TAKES_MORE },
  { id: 3053, name: 'Relentless Shrapnel', icon: 218046, tip: TAKES_MORE },
  { id: 4283, name: 'Shield Smite', icon: 214716, tip: TAKES_MORE },
  { id: 3029, name: 'Onslaught', icon: 214895, tip: TAKES_MORE },
  { id: 1406, name: 'Chain Stratagem', icon: 212809, tip: TAKES_MORE },
  { id: 1451, name: 'Lord of Crowns', icon: 214841, tip: TAKES_MORE },
  { id: 3113, name: 'Toxikon', icon: 214908, tip: TAKES_MORE },
  { id: 4303, name: 'Dokumori', icon: 214726, tip: TAKES_MORE },
  {
    id: 4111,
    name: 'Clawed Muse',
    icon: 214707,
    tip: 'Damage taken is increased while HP recovered via healing actions is reduced.',
  },
  {
    id: 3202,
    name: 'Kuzushi',
    icon: 214954,
    tip: 'Damage taken from the samurai who applied this effect is increased.',
  },
  {
    id: 4306,
    name: 'Debana',
    icon: 214729,
    tip: 'Damage taken from the samurai who applied this effect is increased.',
  },
  {
    id: 3242,
    name: 'Monomachy',
    icon: 214822,
    tip: 'Damage taken from the red mage who applied this effect is increased while damage dealt to said red mage is reduced.',
  },
  {
    id: 4099,
    name: 'Noxious Gnash',
    icon: 214995,
    tip: 'Damage taken from the viper who applied this effect is increased.',
  },
  {
    id: 3177,
    name: 'Life of the Dragon',
    icon: 214935,
    tip: 'Damage dealt and damage taken are increased.',
  },
];

/** Raise the damage a player deals or takes. */
const AMPS: IconInfo[] = [
  ...VULNS,
  {
    id: CELESTIAL_RIVER,
    name: 'Celestial River',
    icon: 218327,
    tip: HEALS_MORE,
  },
  {
    id: 3145,
    name: "Heroes' Fantasia",
    icon: 214915,
    tip: 'Damage dealt and movement speed is increased. Limit gauge is gradually filling.',
  },
  { id: 3139, name: 'Frontline March', icon: 212602, tip: DEALS_MORE },
  { id: 4119, name: 'Star Prism', icon: 213812, tip: DEALS_MORE },
  { id: 3093, name: 'Desperate Measures', icon: 212816, tip: DEALS_MORE },
  {
    id: 2282,
    name: 'Embolden',
    icon: 213409,
    tip: 'Damage dealt is increased while damage taken is reduced.',
  },
  { id: 2022, name: 'Saber Dance', icon: 214859, tip: DEALS_MORE },
  { id: 1991, name: 'Sword Oath', icon: 212505, tip: DEALS_MORE },
  {
    id: 3042,
    name: 'No Mercy',
    icon: 213601,
    tip: `${HEALS_MORE} Movement speed is also increased.`,
  },
  { id: 4109, name: 'Pom Muse', icon: 214705, tip: HEALS_MORE },
];

/** From the arena's events. */
const ARENA: IconInfo[] = [
  {
    id: 3518,
    name: 'Mini',
    icon: 215581,
    tip: 'Shrunk to a fraction of your normal size. Damage dealt and movement speed are reduced, while damage taken is increased.',
  },
  {
    id: 2995,
    name: 'Blackfeather Boost',
    icon: 214981,
    tip: 'Movement speed is increased while weaponskill and spell cast and recast time are reduced.',
  },
  {
    id: 4385,
    name: 'Swift Sprint',
    icon: 214980,
    tip: 'Movement speed is increased.',
  },
  {
    id: HARDCORE,
    name: 'Hardcore',
    icon: 217670,
    tip: 'Damage dealt is increased by 5% a stack, up to 10 stacks.',
  },
];

const IDS = new Set([...STATUSES, ...AMPS].map((s) => s.id));
export const hasIcon = (status: number) => IDS.has(status);

/** When one status is on, the other isn't shown. They overlap for a moment. */
const REPLACED_BY = new Map([
  [GUARD, HALVED_GUARD],
  // The Paean becomes Warden's Grace when it blocks or removes something.
  [PAEAN, WARDENS_GRACE],
]);

/** Celestial River loses a stack this often, but the log has the full 15s. */
const RIVER_MS = 5000;

/** Each orb starts it over with one more stack. The log can repeat one. */
const hardcoreStacks = ({ statuses }: Actor, t: number) => {
  const spans = statuses.filter((s) => s.id === HARDCORE && s.from <= t);
  const stacks = spans.reduce((count, span, i) => {
    const last = spans[i - 1];
    if (!last || last.to < span.from) return 1;
    return span.until > last.until + 500 ? count + 1 : count;
  }, 0);
  return Math.min(stacks, 10);
};

/** Never 0. */
const wholeSeconds = (ms: number) => Math.max(1, Math.ceil(ms / 1000 - 0.05));

export type PlayerIcon = {
  name: string;
  icon: number;
  tip: string;
  /** Whole seconds. */
  left: number;
};

const ELIXIR = 29055;
export const ELIXIR_ICON = 9582;
const ELIXIR_CAST_MS = 4500;

export const playerIconsAt = (
  actor: Actor,
  t: number,
  show: { statuses: boolean; arena: boolean; amps: boolean },
  amps = AMPS,
): PlayerIcon[] => {
  const on = new Map<number, Status>();
  spansAt(actor.statuses, t).forEach((s) => {
    if (!on.has(s.id)) on.set(s.id, s);
  });
  const stacksOf = ({ id, stacks }: Status) =>
    id === HARDCORE ? hardcoreStacks(actor, t) : stacks;
  const endOf = (status: Status) =>
    status.id === CELESTIAL_RIVER
      ? Math.min(status.until, status.from + RIVER_MS * status.stacks)
      : status.until;

  const shown = [
    ...(show.statuses ? STATUSES : []),
    ...(show.amps ? amps : []),
    ...(show.arena ? ARENA : []),
  ];
  const icons = [...new Set(shown)].flatMap((info): PlayerIcon[] => {
    const { id, name, icon, tip, seconds = Infinity } = info;
    const status = on.get(id);
    if (!status || on.has(REPLACED_BY.get(id) ?? 0)) return [];
    const left = wholeSeconds(Math.min(endOf(status) - t, seconds * 1000));
    // There's an icon for each number of stacks.
    return [{ name, icon: icon + stacksOf(status) - 1, tip, left }];
  });
  const cast = spansAt(actor.casts, t)[0];
  if (cast?.id === ELIXIR) {
    icons.push({
      name: 'Standard-issue Elixir',
      icon: ELIXIR_ICON,
      tip: 'Restores HP and MP to maximum when the cast finishes.',
      left: wholeSeconds(cast.from + ELIXIR_CAST_MS - t),
    });
  }
  return icons;
};

export const isGuarding = ({ statuses }: Actor, t: number) =>
  spansAt(statuses, t).some(({ id }) => id === GUARD || id === HALVED_GUARD);

export const GUARD_ACTION_ICON = 9581;
export const GUARDIAN_ACTION_ICON = 9584;
const GUARDIAN = 29066;
/** Guard and Guardian have the same cooldown. A knockout resets both. */
const COOLDOWN_MS = 30_000;

/** Whole seconds until it's up, 0 if it is. */
const cooldownAt = (
  { deaths }: ReplayModel,
  { index }: Actor,
  used: number | undefined,
  t: number,
) => {
  if (used === undefined || t >= used + COOLDOWN_MS) return 0;
  const isReset = deaths.some((d) => d.s === index && d.t > used && d.t <= t);
  return isReset ? 0 : wholeSeconds(used + COOLDOWN_MS - t);
};

export const guardCooldownAt = (model: ReplayModel, actor: Actor, t: number) =>
  cooldownAt(
    model,
    actor,
    actor.statuses.findLast((s) => s.id === GUARD && s.from <= t)?.from,
    t,
  );

/** Undefined for other jobs, and for older caches without uses. */
export const guardianCooldownAt = (
  model: ReplayModel,
  actor: Actor,
  t: number,
) =>
  actor.job === 'PLD' && actor.uses.length > 0
    ? cooldownAt(
        model,
        actor,
        actor.uses.findLast((u) => u.id === GUARDIAN && u.t <= t)?.t,
        t,
      )
    : undefined;

/** In the order the game numbers them. */
export const SIGN_ICONS = [
  61201, 61202, 61203, 61204, 61205, 61211, 61212, 61213, 61221, 61222, 61231,
  61232, 61233, 61234, 61206, 61207, 61208,
];

/** The game gives this one to follow-up hits, which nobody presses. */
const NO_ICON = 405;

/** Icon of the last action a player pressed. */
export const lastUseIcon = (
  { uses }: Actor,
  t: number,
  iconOf: (action: number) => number | undefined,
) => {
  const isShown = (icon: number | undefined) =>
    icon !== undefined && icon !== NO_ICON;
  const last = uses.findLast((u) => u.t <= t && isShown(iconOf(u.id)));
  return last && iconOf(last.id);
};
