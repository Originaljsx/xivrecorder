import { VideoCategory } from '../types/VideoCategory';

export type RecorderStatus =
  | { kind: 'waiting' }
  | { kind: 'ready' }
  | { kind: 'overrunning' }
  | { kind: 'reconfiguring' }
  | { kind: 'recording'; start: number; category: VideoCategory }
  | { kind: 'invalid'; error: string };

export type MicStatus = 'none' | 'muted' | 'listening';

export type Hotkey = {
  /** Key code, or -1. */
  key: number;
  /** -1 for a key. */
  mouseButton: number;
  /** Comma separated: alt, ctrl, shift, win */
  modifiers: string;
};

export type FileInfo = { name: string; size: number; mtime: number };

/** Shown to the user, so problems don't go unnoticed. */
export type ErrorReport = {
  date: Date;
  reason: string;
};

/**
 * Type that describes the player deaths that are detected and stored
 * with the metadata for a video.
 */
export type PlayerDeathType = {
  name: string;
  timestamp: Date;
  killerName?: string;
};

export type VideoQueueItem = {
  source: string;
  suffix: string;
  offset: number;
  duration: number;
  clip: boolean;
  metadata: Metadata;
};

/**
 * This is what we write to the .json files. We use "raw" subtypes here to
 * represent any classes as writing entire classes to JSON files causes
 * problems on the frontend.
 */
export type Metadata = {
  category: VideoCategory;
  parentCategory?: VideoCategory; // present if it's a clip
  duration: number;
  start?: number; // epoch start time of activity
  date?: number; // alias for start, used by some FFXIV activities
  clippedAt?: number; // epoch time of clipping
  result: boolean;
  /** pvpstats | crystal | unknown */
  resultSource?: string;
  /** CC, from PvpStats */
  localTeam?: string;
  /** CC, from PvpStats */
  winner?: string;
  /** CC, from PvpStats */
  pvpStats?: PvpStatsMatch;
  zoneID?: number;
  zoneName?: string;
  player?: RawCombatant;
  deaths?: PlayerDeathType[];
  combatants: RawCombatant[];
  overrun: number;
  tag?: string;
  delete?: boolean; // signals video should be deleted when possible
  uniqueHash?: string; // used to group multiple viewpoints of one activity
  /** In bytes. */
  size?: number;
  /** OBS encoder id. */
  encoder?: string;
  protected?: boolean;
  appVersion?: string;
};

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

/** From tools/pvpstats-export. */
export type PvpStatsPlayer = Scores & {
  name: string;
  world: string;
  job: string;
  jobId: number;
  team: TeamName;
  rankTier?: string;
  rankRiser?: number;
};

export type PvpStatsTeam = Scores & {
  progress: number;
  players: PvpStatsPlayer[];
};

export type PvpStatsRank = {
  tier: string;
  riser: number;
  stars: number;
  credit: number;
};

/** From the plugin. */
export type PvpStatsSnapshot = {
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  /** Percent of max HP. */
  shield: number;
  /** [status id, stacks] */
  statuses: [number, number][];
};

export type PvpStatsLimitBreak = {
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
  castSnapshots?: Record<string, PvpStatsSnapshot>;
  effectSnapshots?: Record<string, PvpStatsSnapshot>;
};

export type PvpStatsKill = {
  timestamp: number;
  victim: string;
  victimWorld?: string;
  killer?: string;
  killerWorld?: string;
  victimSnapshot?: PvpStatsSnapshot;
  killerSnapshot?: PvpStatsSnapshot;
};

/** From the plugin's replay. */
export type PvpStatsPickup = {
  /** Epoch ms, plugin clock. */
  timestamp: number;
  player: string;
  playerWorld?: string;
  /** Player position (x east, z south). */
  x: number;
  z: number;
};

/** `kind` is the plugin's ArenaEventKind. */
export type PvpStatsArenaEvent = {
  /** Epoch ms, plugin clock. */
  timestamp: number;
  kind: string;
  /** Affected players, if any. */
  players: string[];
  /** Hardcore stacks (bomb core) or damage per player (Sabotender). */
  value: number;
};

/** From the plugin's replay. `kind` is the plugin's ReplayMarkerKind. */
export type PvpStatsMarker = {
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

type PvpStatsMapEvent = {
  timestamp: number;
  type: string;
};

export type PvpStatsProgressPoint = {
  /** Epoch ms. */
  t: number;
  /** Progress percentage (0..100 for team/mid, -100..100 for crystal). */
  p: number;
};

export type PvpStatsKeyCasts = {
  recuperate: number;
  guard: number;
  purify: number;
  elixir: number;
  sprint: number;
  medkits: number;
  limitBreaks: number;
};

export type PvpStatsActionSummary = {
  id: number;
  isStatus?: boolean;
  isMedkit?: boolean;
  /** Index in actionSets. */
  set?: number;
  casts: number;
  targets: number;
  impacts: number;
  damage: number;
  heal: number;
  statusHits: number;
  statusMisses: number;
};

/** From the IINACT log. */
export type CCLogDeath = {
  /** Without world, the log doesn't have it. */
  name: string;
  /** Epoch ms of the killing blow, or of the death line. */
  t: number;
  /** Last MP while alive. */
  mp?: number;
  /** Seconds since their last Guard, if under 30. */
  guardAgo?: number;
};

/** From the IINACT log, in HP. Accurate to ~1% of the target's max HP. */
/** Action id -> [uses, wasted uses by the target's name]. */
export type CCLogUses = Record<number, [number, Record<string, number>]>;

export type CCLogShieldStat = {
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
  uses?: CCLogUses;
  /** Average damage absorbed by each Radiant Aegis. */
  aegisAbsorbed?: number;
};

export enum KeyActionKind {
  Defensive = 0,
  /** Stun, silence, deep freeze, transformation, knockback */
  CrowdControl = 1,
  Hinder = 2,
  Guard = 3,
  /** Shield Smite or Chain Stratagem on Guard */
  GuardCrack = 4,
  /** Damage taken debuff on an enemy */
  Vulnerability = 5,
  /** Damage buff on allies. 6 is medicine kits in the plugin. */
  Amplification = 7,
}

/**
 * Defensives and crowd control for the timeline, from the IINACT log.
 * Events are [epoch ms, action id, kind, actor, status id, ...targets]. Actor
 * and targets index `names`, and kind is KeyActionKind.
 */
export type CCLogActions = {
  names: string[];
  ev: number[][];
};

/** Epoch ms. */
export type CCLogRequest = { id: string; start: number; end: number };

export type CCLogStats = {
  deaths: CCLogDeath[];
  /** By character name. */
  shields: Record<string, CCLogShieldStat>;
  actions: CCLogActions;
};

/** Flat arrays to keep it small. Times are ms since `t0`. */
export type CCReplayActor = {
  /** From the log, e.g. "1006007A". */
  id: string;
  name: string;
  kind: 'player' | 'crystal';
  /** ClassJob id. */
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
 * Actor indexes are -1 for anything that is not a tracked actor.
 */
export type CCReplayEvent =
  | {
      t: number;
      k: 'a';
      s: number;
      id: number;
      n: string;
      g: number[][];
      /** Set when it's used, not when it lands. Missing in older caches. */
      u?: true;
    }
  | {
      t: number;
      k: 'c';
      s: number;
      id: number;
      n: string;
      g: number;
      d: number;
    }
  | { t: number; k: 'x'; s: number }
  | { t: number; k: 'd'; s: number; g: number }
  | {
      t: number;
      k: 's';
      s: number;
      id: number;
      n: string;
      g: number;
      d: number;
      /** Stacks, only for a few statuses. */
      c?: number;
    }
  | { t: number; k: 'r'; s: number; id: number }
  | { t: number; k: 'p'; s: number; id: number; x: number; y: number }
  /** Target mark `id` (0 is Attack 1) put on or removed from `s`. */
  | { t: number; k: 'm'; s: number; id: number; on: boolean };

/** Times are on the log's (server) clock. */
export type CCReplay = {
  v: number;
  /** TerritoryType id. */
  zone: number;
  zoneName: string;
  /** Epoch ms. */
  t0: number;
  /** ms since t0. */
  length: number;
  /** ms since t0, if seen. */
  start?: number;
  end?: number;
  actors: CCReplayActor[];
  events: CCReplayEvent[];
};

/** One match from PvpStats' `cctimeline` collection. */
export type PvpStatsTimeline = {
  limitBreaks: PvpStatsLimitBreak[];
  kills: PvpStatsKill[];
  mapEvents: PvpStatsMapEvent[];
  crystalPosition: PvpStatsProgressPoint[];
  teamProgress: Partial<Record<TeamName, PvpStatsProgressPoint[]>>;
  teamMidProgress: Partial<Record<TeamName, PvpStatsProgressPoint[]>>;
  keyCasts: Record<string, PvpStatsKeyCasts>;
  actions: Record<string, PvpStatsActionSummary[]>;
  /** Missing for older matches. */
  pickups?: PvpStatsPickup[];
  arenaEvents?: PvpStatsArenaEvent[];
  markers?: PvpStatsMarker[];
  /** Player name -> epoch ms, percent repeated. */
  limitGauge?: Record<string, number[]>;
};

export type PvpStatsMatch = {
  id: string;
  timelineId?: string | null;
  dutyStart?: number;
  matchStart?: number;
  matchEnd?: number;
  arena?: string;
  matchType?: string;
  territoryId?: number;
  winner: TeamName | 'Unknown';
  localPlayer?: string;
  localTeam?: TeamName;
  isOvertime?: boolean;
  isBookmarked?: boolean;
  tags?: string;
  dataCenter?: string | null;
  /** Seconds. */
  duration?: number;
  rankBefore?: PvpStatsRank;
  rankAfter?: PvpStatsRank;
  teams: Partial<Record<TeamName, PvpStatsTeam>>;
  timeline?: PvpStatsTimeline;
};

/**
 * All fields in the raw type can be undefined to force us to check them
 * before use. In theory anything can be present or not present in the
 * metadata files.
 */
export type RawCombatant = {
  _entityId?: string;
  _name?: string;
  _jobId?: number;
  _level?: number;
  _worldName?: string;
  _teamId?: number;
};

/**
 * Frontend metadata type, this is Metadata above plus a bunch of fields we
 * add when reading the file.
 */
export type RendererVideo = Metadata & {
  videoName: string;
  mtime: number;
  videoSource: string;
  isProtected: boolean;
  multiPov: RendererVideo[];
  uniqueId: string;
};

export enum AudioSourceType {
  OUTPUT = 'wasapi_output_capture',
  INPUT = 'wasapi_input_capture',
  PROCESS = 'wasapi_process_output_capture',
}

export type AudioSource = {
  id: string;
  type: AudioSourceType;
  friendly?: string;
  device?: string | number;
  volume: number;
  /** Muted sources stay in the scene and keep their volume. */
  muted?: boolean;
  /** Bitmask of OBS tracks. Defaults to track 1. */
  tracks?: number;
};

export type DiskStatus = {
  usage: number;
  limit: number;
};

export enum SceneItem {
  OVERLAY = 'Overlay',
  GAME = 'Game',
}

export type BoxDimensions = {
  x: number;
  y: number;
  width: number;
  height: number;
  cropLeft: number;
  cropRight: number;
  cropTop: number;
  cropBottom: number;
};

export enum SoundAlerts {
  MANUAL_RECORDING_ERROR = 'manual-recording-error',
  MANUAL_RECORDING_START = 'manual-recording-start',
  MANUAL_RECORDING_STOP = 'manual-recording-stop',
}
