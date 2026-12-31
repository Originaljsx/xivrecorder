export type ViewOptions = {
  names: boolean;
  trails: boolean;
  targets: boolean;
  /** Lines and numbers of damage and healing. */
  effects: boolean;
  follow: boolean;
  kits: boolean;
  /** The arena's events. */
  arena: boolean;
  /** The circles and animations of limit breaks. */
  lbs: boolean;
  /** The circles of other actions. */
  abilities: boolean;
  /** Buffs and crowd control. */
  statuses: boolean;
  /** Target marks. */
  signs: boolean;
  /** What raises damage. */
  amps: boolean;
  /** Last action, right of the HP bar. */
  uses: boolean;
};

export const DEFAULT_OPTIONS: ViewOptions = {
  names: true,
  trails: true,
  targets: false,
  effects: true,
  follow: false,
  kits: true,
  arena: true,
  lbs: true,
  abilities: true,
  statuses: true,
  signs: true,
  amps: false,
  uses: true,
};
