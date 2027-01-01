/** Flat arrays to keep it small. Times are ms since `t0`. */
export type ReplayActor = {
  /** From the log, e.g. "1006007A". */
  id: string;
  name: string;
  kind: 'player' | 'crystal';
  /** ClassJob ID. */
  job?: number;
  /** [t, x, y, z, heading]. x east, y south, z up. */
  pos: number[];
  /** [t, hp, maxHp, mp] */
  vit: number[];
  /** [t, percent of max HP] on change. */
  shield?: number[];
  /** [t, actorIndex] on change, -1 for no target. */
  tgt: number[];
  /** When they left the match, came back, left again... */
  away?: number[];
};

/**
 * Something that happened in a replay. `k` is the kind:
 *  a = action landed (g: [actorIndex, amount, 0 none | 1 damage | 2 heal][])
 *  c = cast started (g: target index, d: cast seconds)
 *  x = cast cancelled or interrupted
 *  d = knockout (s: victim, g: killer)
 *  s / r = status gained / removed (s: who has it, g: who applied it)
 *  p = a limit break, Seraph or turret put on the ground (x east, y south)
 *  m = target mark `id` (0 is Attack 1) put on or removed from `s`
 * Actor indexes are -1 for anything that is not a tracked actor.
 */
export type ReplayEvent =
  | {
      t: number;
      k: 'a';
      s: number;
      id: number;
      g: number[][];
      /** Set when it's used, not when it lands. */
      u?: true;
    }
  | { t: number; k: 'c'; s: number; id: number; g: number; d: number }
  | { t: number; k: 'x'; s: number }
  | { t: number; k: 'd'; s: number; g: number }
  | {
      t: number;
      k: 's';
      s: number;
      id: number;
      g: number;
      d: number;
      /** Stacks, only for a few statuses. */
      c?: number;
    }
  | { t: number; k: 'r'; s: number; id: number }
  | { t: number; k: 'p'; s: number; id: number; x: number; y: number }
  | { t: number; k: 'm'; s: number; id: number; on: boolean };

/** Times are on the log's (server) clock. */
export type Replay = {
  v: number;
  /** TerritoryType ID. */
  zone: number;
  /** Epoch ms. */
  t0: number;
  /** ms since t0. */
  length: number;
  /** ms since t0, if seen. */
  start?: number;
  end?: number;
  actors: ReplayActor[];
  /** When the log has the crystal, if the way in between is worked out. */
  crystalKnown?: number[];
  events: ReplayEvent[];
};
