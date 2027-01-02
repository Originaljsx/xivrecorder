/** Matches as the plugin saves them, and what the log adds. */
export {
  KeyActionKind,
  type Replay,
  type ReplayActor,
  type ReplayEvent,
} from 'pvp-log';

export type TeamName = 'Astra' | 'Umbra';

export type Scores = {
  kills?: number;
  deaths?: number;
  assists?: number;
  damageDealt?: number;
  damageTaken?: number;
  hpRestored?: number;
  /** Seconds. For teams, the time anyone was on it. */
  timeOnCrystal?: number;
};

export type MatchPlayer = Scores & {
  name: string;
  world: string;
  job: string;
  jobId: number;
  team: TeamName;
  rankTier?: string;
  rankRiser?: number;
};

export type Team = Scores & {
  /** Missing if the log doesn't have the crystal. */
  progress?: number;
  players: MatchPlayer[];
};

export type Rank = {
  tier: string;
  riser: number;
  stars: number;
  credit: number;
};

export type PlayerState = {
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  /** Percent of max HP. */
  shield: number;
  /** [status id, stacks] */
  statuses: [number, number][];
};

export type LimitBreakUse = {
  actionId: number;
  /** Epoch ms. */
  timestamp: number;
  /** Epoch ms of impact, missing if ghosted. */
  effectTimestamp?: number;
  actor: string;
  actorWorld: string;
  targets: string[];
  ghosted: boolean;
  /** By player name, on cast and on impact. */
  castSnapshots?: Record<string, PlayerState>;
  effectSnapshots?: Record<string, PlayerState>;
};

export type Kill = {
  timestamp: number;
  victim: string;
  victimWorld?: string;
  killer?: string;
  killerWorld?: string;
  /** BNpcName ID, if something in the arena did it. */
  killerNpc?: number;
  victimSnapshot?: PlayerState;
  killerSnapshot?: PlayerState;
};

export type KitPickupInfo = {
  /** Epoch ms. */
  timestamp: number;
  player: string;
  playerWorld?: string;
  /** Player position (x east, z south). */
  x: number;
  z: number;
};

/** `kind` is the plugin's ArenaEventKind. */
export type ArenaEventInfo = {
  /** Epoch ms. */
  timestamp: number;
  kind: string;
  /** Affected players, if any. */
  players: string[];
  /** Hardcore stacks (bomb core) or damage per player (Sabotender). */
  value: number;
};

/** `kind` is the plugin's ReplayMarkerKind. */
export type ArenaMarkerInfo = {
  kind: string;
  /** Action id, for casts. */
  id: number;
  /** Epoch ms. For casts, start and end of the cast. */
  start: number;
  end: number;
  /** x east, z south */
  x: number;
  z: number;
  /** Epoch ms, x, z repeated. Only for markers that move. */
  path?: number[];
  /** Who took a pile of gold. Missing if unknown and in older data. */
  player?: string;
};

type MapEvent = {
  timestamp: number;
  type: string;
};

export type ProgressPoint = {
  /** Epoch ms. */
  t: number;
  /** Progress percentage (0..100 for team/mid, -100..100 for crystal). */
  p: number;
};

export type KeyCasts = {
  recuperate: number;
  guard: number;
  purify: number;
  elixir: number;
  sprint: number;
  medkits: number;
  limitBreaks: number;
};

export type ActionSums = {
  targets: number;
  damage: number;
  heal: number;
  mpDrain: number;
  mpGain: number;
  statusHits: number;
  statusMisses: number;
};

export type ActionSummary = ActionSums & {
  id: number;
  isStatus?: boolean;
  isMedkit?: boolean;
  /** Index in actionSets. */
  set?: number;
  /** What the actions leave of the scoreboard's damage and healing. */
  isUnknown?: boolean;
  casts: number;
  /** By "Name World". */
  on: Record<string, ActionSums & { uses?: number }>;
};

export type PlayerDeath = {
  /** Without world, the log doesn't have it. */
  name: string;
  /** Epoch ms of the killing blow, or of the death line. */
  t: number;
  /** Last MP while alive. */
  mp?: number;
  /** Seconds since their last Guard, if under 30. */
  guardAgo?: number;
};

/** In HP. Accurate to ~1% of the target's max HP. */
/** Action id -> [uses, wasted uses by the target's name]. */
type LogUses = Record<number, [number, Record<string, number>]>;

export type PlayerLogStat = {
  /** To anyone, including themselves. */
  given: number;
  /** Part of `given` that absorbed damage. */
  effective: number;
  /** By shields from anyone. */
  absorbed: number;
  /** Damage dealt that was absorbed by enemy shields. */
  blocked: number;
  /** Action name -> [given, effective, times cast]. */
  by: Record<string, [number, number, number]>;
  /** Damage prevented by this player's mitigation. No DoTs. */
  mitigated?: number;
  /** By status name. */
  mitigatedBy?: Record<string, number>;
  /** Part of `mitigated` from Guard. */
  mitigatedGuard?: number;
  mitigatedGuardNames?: string[];
  /**
   * Extra damage other players dealt because of this player's buffs and
   * debuffs.
   */
  amplified?: number;
  /** By status name. */
  amplifiedBy?: Record<string, number>;
  /** HP Restored by action or status name. */
  healedBy?: Record<string, number>;
  /** Without overheal. */
  healedEffectiveBy?: Record<string, number>;
  /**
   * Healing on others prevented by this player's healing reductions, by status
   * name.
   */
  healingReducedBy?: Record<string, number>;
  /** Part of HP Restored from Recuperate and Standard-issue Elixir. */
  healedRecuperate?: number;
  healedRecuperateNames?: string[];
  /** Job abilities that can go to waste. */
  uses?: LogUses;
  /** Average damage absorbed by each Radiant Aegis. */
  aegisAbsorbed?: number;
};

/**
 * Defensives and crowd control for the timeline,.
 * Events are [epoch ms, action id, kind, actor, status id, ...targets]. Actor
 * and targets index `names`, and kind is KeyActionKind.
 */
type LogActions = {
  names: string[];
  ev: number[][];
};

export type MatchStats = {
  deaths: PlayerDeath[];
  /** By character name. */
  shields: Record<string, PlayerLogStat>;
  actions: LogActions;
};

export type MatchTimeline = {
  limitBreaks: LimitBreakUse[];
  kills: Kill[];
  mapEvents: MapEvent[];
  crystalPosition: ProgressPoint[];
  teamProgress: Partial<Record<TeamName, ProgressPoint[]>>;
  teamMidProgress: Partial<Record<TeamName, ProgressPoint[]>>;
  keyCasts: Record<string, KeyCasts>;
  actions: Record<string, ActionSummary[]>;
  /** What the arena did, by BNpcName ID. */
  npcActions?: Record<string, ActionSummary[]>;
  /** Missing for older matches. */
  pickups?: KitPickupInfo[];
  arenaEvents?: ArenaEventInfo[];
  markers?: ArenaMarkerInfo[];
  /** Player name -> epoch ms, percent repeated. */
  limitGauge?: Record<string, number[]>;
};

export type Match = {
  id: string;
  timelineId?: string | null;
  dutyStart?: number;
  matchStart?: number;
  matchEnd?: number;
  arena?: string;
  matchType?: string;
  /** Scores added up from the log, as the results screen wasn't seen. */
  estimated?: boolean;
  /** READER_VERSION when it was read. */
  readBy?: number;
  territoryId?: number;
  winner: TeamName | 'Unknown';
  localPlayer?: string;
  localTeam?: TeamName;
  isOvertime?: boolean;
  isBookmarked?: boolean;
  tags?: string;
  /** On ccstats. */
  isShared?: boolean;
  /** If the plugin saved it too. Not in the saved matches. */
  plugin?: {
    timelineId: string | undefined;
    /** How far the log's clock is ahead of the plugin's, in ms. */
    ahead?: number;
    /** There's no log of it. */
    isAlone?: boolean;
  };
  dataCenter?: string | null;
  /** Seconds. */
  duration?: number;
  rankBefore?: Rank;
  rankAfter?: Rank;
  teams: Partial<Record<TeamName, Team>>;
  timeline?: MatchTimeline;
};
