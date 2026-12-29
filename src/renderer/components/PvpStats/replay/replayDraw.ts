/** Shared by the 2D and 3D replay. */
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
  kits?: boolean;
  arena?: boolean;
};

export type ViewProps = {
  model: ReplayModel;
  arena: ArenaMap | null;
  /** 3D only. */
  scenery?: Object3D | null;
  /** 3D only. */
  hideRoof?: boolean;
  terrain: Terrain;
  /** ms since t0, read every frame. */
  timeRef: MutableRefObject<number>;
  selected: number | null;
  onSelect: (actor: number | null) => void;
  options: ViewOptions;
};

/** In ms of replay time. */
export const EFFECT_MS = 900;
export const TRAIL_MS = 4000;
export const DAMAGE = '#ff5a4d';
export const HEAL = '#5dff7a';
/** Brighter when full. */
export const limitGaugeColor = (gauge: number) =>
  gauge >= 1 ? '#ffe34f' : '#dc8c1e';
export const SELECT = '#ffff66';
export const CRYSTAL = '#7fe9ff';
export const SHIELD = '#ffe97f';
export const MP = '#22d3c5';

const icons = new Map<string, HTMLImageElement | null>();

/** Undefined until loaded. */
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

/** Undefined until loaded. */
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

/** Standard-issue Elixir */
export const kitIconImage = gameIcon(9582);
export const miniIconImage = gameIcon(215581);

export const shortNumber = (n: number) =>
  n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n);

/** "Firstname L." */
export const shortName = (name: string) => {
  const [first, last] = name.split(' ');
  return last ? `${first} ${last[0]}.` : first;
};

export const isGuard = (statusName: string) => statusName === 'Guard';
