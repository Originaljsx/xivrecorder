/** Bits shared by the 2D and 3D replay views. */
import { MutableRefObject } from 'react';
import type { Object3D } from 'three';
import { iconUrl } from '../xivGameData';
import { getJob } from '../ccData';
import { ArenaMap } from './arenaMap';
import { ReplayModel, Terrain } from './replayModel';

export type ViewOptions = {
  names: boolean;
  trails: boolean;
  targets: boolean;
  effects: boolean;
  follow: boolean;
  /** Medicine kits and their cooldowns. */
  kits?: boolean;
  /** Arena events: bombs, feathers, tornadoes, creatures and so on. */
  arena?: boolean;
};

export type ViewProps = {
  model: ReplayModel;
  arena: ArenaMap | null;
  /** The real arena scenery (3D view only), once it has loaded. */
  scenery?: Object3D | null;
  /** Cut the scenery off above head height (3D view only). */
  hideRoof?: boolean;
  terrain: Terrain;
  /** Current replay time in ms since t0; the views read it every frame. */
  timeRef: MutableRefObject<number>;
  selected: number | null;
  onSelect: (actor: number | null) => void;
  options: ViewOptions;
};

/** How long an action's line and number stay on screen (replay ms). */
export const EFFECT_MS = 900;
export const TRAIL_MS = 4000;
export const DAMAGE = '#ff5a4d';
export const HEAL = '#5dff7a';
/** Limit gauge: brighter once the limit break is ready. */
export const limitGaugeColor = (gauge: number) =>
  gauge >= 1 ? '#ffe34f' : '#dc8c1e';
export const SELECT = '#ffff66';
export const CRYSTAL = '#7fe9ff';
/** Shields are drawn over the top of the HP bar. */
export const SHIELD = '#ffe97f';
/** MP bars are teal for both teams, apart from the blue and red HP bars. */
export const MP = '#22d3c5';

const icons = new Map<string, HTMLImageElement | null>();

/** Job icon as a drawable image, or undefined until (unless) it loads. */
export const jobIconImage = (job: string | undefined, onLoad: () => void) => {
  const info = getJob(job);
  if (!info) return undefined;
  const known = icons.get(info.abbr);
  if (known !== undefined) return known?.complete ? known : undefined;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = onLoad;
  img.onerror = () => icons.set(info.abbr, null);
  img.src = iconUrl(info.icon);
  icons.set(info.abbr, img);
  return undefined;
};

/** A game icon as a drawable image, or undefined until (unless) it loads. */
const gameIcon = (id: number) => {
  let icon: HTMLImageElement | null | undefined;
  return () => {
    if (icon !== undefined) return icon?.complete ? icon : undefined;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => {
      icon = null;
    };
    img.src = iconUrl(id);
    icon = img;
    return undefined;
  };
};

/** The Standard-issue Elixir's icon, which medicine kits are drawn with too. */
export const kitIconImage = gameIcon(9582);
/** The Mini status. */
export const miniIconImage = gameIcon(215581);

export const shortNumber = (n: number) =>
  n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n);

/** "Firstname L." keeps labels readable when ten of them are on screen. */
export const shortName = (name: string) => {
  const [first, last] = name.split(' ');
  return last ? `${first} ${last[0]}.` : first;
};

export const isGuard = (statusName: string) => statusName === 'Guard';
