import { Size } from 'electron';
import { Language } from '../localisation/translations';
import { VideoCategory } from '../types/VideoCategory';
import { Tag } from 'react-tag-autocomplete';
import { DateValueType } from 'react-tailwindcss-datepicker';

/**
 * Application recording status.
 */
enum RecStatus {
  WaitingForFFXIV,
  Recording,
  InvalidConfig,
  ReadyToRecord,
  FatalError,
  Overrunning,
  Reconfiguring,
}

type ActivityStatus = {
  category: VideoCategory;
  start: number;
};

enum MicStatus {
  NONE,
  MUTED,
  LISTENING,
}

/**
 * Application saving status.
 */
enum SaveStatus {
  Saving,
  NotSaving,
}

/**
 * We display any OBS crashes on the frontend so we don't silently recover
 * and have the user think all is well.
 */
type ErrorReport = {
  date: Date;
  reason: string;
};

type Crashes = ErrorReport[];

/**
 * Type that describes the player deaths that are detected and stored
 * with the metadata for a video.
 */
type PlayerDeathType = {
  name: string;
  timestamp: Date;
  killerName?: string;
};

/**
 * Type that describes selected video player settings that we want to keep
 * across changes in the UI like selecting a new video, new category, etc.
 */
type VideoPlayerSettings = {
  muted: boolean;
  volume: number;
};

enum FileSortDirection {
  NewestFirst,
  OldestFirst,
}

/**
 * Signature for the file finder getSortedFiles() to be used as typing
 * for methods/classes that accept it being injected.
 */
type FileFinderCallbackType = (
  dir: string,
  pattern: string,
  sortDirection?: FileSortDirection,
) => Promise<FileInfo[]>;

/**
 * Specifies the format that we use in Settings to display monitors
 * to the user.
 */
type OurDisplayType = {
  id: number;
  index: number;
  physicalPosition: string;
  primary: boolean;
  displayFrequency: number;
  depthPerComponent: number;
  size: Size;
  physicalSize: Size;
  aspectRatio: number;
  scaleFactor: number;
};

type NumberKeyToStringValueMapType = {
  [id: number]: string;
};

type StringKeyToNumberValueMapType = {
  [id: string]: number;
};

type FileInfo = {
  name: string;
  size: number;
  mtime: number;
  birthTime: number;
};

type VideoQueueItem = {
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
type Metadata = {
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

/** From tools/pvpstats-export. */
type PvpStatsPlayer = {
  name: string;
  world: string;
  job: string;
  jobId: number;
  team: 'Astra' | 'Umbra';
  rankTier?: string;
  rankRiser?: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  damageDealt?: number;
  damageTaken?: number;
  hpRestored?: number;
  /** Seconds. */
  timeOnCrystal?: number;
};

type PvpStatsTeam = {
  progress: number;
  players: PvpStatsPlayer[];
  kills?: number;
  deaths?: number;
  assists?: number;
  damageDealt?: number;
  damageTaken?: number;
  hpRestored?: number;
  /** Seconds, whole team. */
  timeOnCrystal?: number;
};

type PvpStatsRank = {
  tier: string;
  riser: number;
  stars: number;
  credit: number;
};

/** From the plugin. */
type PvpStatsSnapshot = {
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  /** Percent of max HP. */
  shield: number;
  /** [status id, stacks] */
  statuses: [number, number][];
};

type PvpStatsLimitBreak = {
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

type PvpStatsKill = {
  timestamp: number;
  victim: string;
  victimWorld?: string;
  killer?: string;
  killerWorld?: string;
  victimSnapshot?: PvpStatsSnapshot;
  killerSnapshot?: PvpStatsSnapshot;
};

/** From the plugin's replay. */
type PvpStatsPickup = {
  /** Epoch ms, plugin clock. */
  timestamp: number;
  player: string;
  playerWorld?: string;
  /** Player position (x east, z south). */
  x: number;
  z: number;
};

/** `kind` is the plugin's ArenaEventKind. */
type PvpStatsArenaEvent = {
  /** Epoch ms, plugin clock. */
  timestamp: number;
  kind: string;
  /** Affected players, if any. */
  players: string[];
  /** Hardcore stacks (bomb core) or damage per player (Sabotender). */
  value: number;
};

/** From the plugin's replay. `kind` is the plugin's ReplayMarkerKind. */
type PvpStatsMarker = {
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

type PvpStatsProgressPoint = {
  /** Epoch ms. */
  t: number;
  /** Progress percentage (0..100 for team/mid, -100..100 for crystal). */
  p: number;
};

type PvpStatsKeyCasts = {
  recuperate: number;
  guard: number;
  purify: number;
  elixir: number;
  sprint: number;
  medkits: number;
  limitBreaks: number;
};

type PvpStatsActionSummary = {
  id: number;
  isStatus?: boolean;
  isMedkit?: boolean;
  /** Index into ACTION_SETS. */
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
type CCLogDeath = {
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
type CCLogUses = Record<number, [number, Record<string, number>]>;

type CCLogShieldStat = {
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

/**
 * Defensives and crowd control for the timeline, from the IINACT log.
 * Events are [epoch ms, action id, kind, actor, status id, ...targets]. Actor
 * and targets index `names`, and kind is KeyActionKind.
 */
type CCLogActions = {
  names: string[];
  ev: number[][];
};

/** Flat arrays to keep it small. Times are ms since `t0`. */
type CCReplayActor = {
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
type CCReplayEvent =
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
type CCReplay = {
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
type PvpStatsTimeline = {
  limitBreaks: PvpStatsLimitBreak[];
  kills: PvpStatsKill[];
  mapEvents: PvpStatsMapEvent[];
  crystalPosition: PvpStatsProgressPoint[];
  teamProgress: {
    Astra?: PvpStatsProgressPoint[];
    Umbra?: PvpStatsProgressPoint[];
  };
  teamMidProgress: {
    Astra?: PvpStatsProgressPoint[];
    Umbra?: PvpStatsProgressPoint[];
  };
  keyCasts: Record<string, PvpStatsKeyCasts>;
  actions: Record<string, PvpStatsActionSummary[]>;
  /** Missing for older matches. */
  pickups?: PvpStatsPickup[];
  arenaEvents?: PvpStatsArenaEvent[];
  markers?: PvpStatsMarker[];
  /** Player name -> epoch ms, percent repeated. */
  limitGauge?: Record<string, number[]>;
};

type PvpStatsMatch = {
  id: string;
  timelineId?: string | null;
  dutyStart?: number;
  matchStart?: number;
  matchEnd?: number;
  arena?: string;
  matchType?: string;
  territoryId?: number;
  winner: 'Astra' | 'Umbra' | 'Unknown';
  localPlayer?: string;
  localTeam?: 'Astra' | 'Umbra';
  isOvertime?: boolean;
  isBookmarked?: boolean;
  tags?: string;
  dataCenter?: string | null;
  /** Seconds. */
  duration?: number;
  rankBefore?: PvpStatsRank;
  rankAfter?: PvpStatsRank;
  teams: { Astra?: PvpStatsTeam; Umbra?: PvpStatsTeam };
  timeline?: PvpStatsTimeline;
};

type PvpStatsStatus = {
  enabled: boolean;
  available: boolean;
  databasePath?: string;
};

/**
 * All fields in the raw type can be undefined to force us to check them
 * before use. In theory anything can be present or not present in the
 * metadata files.
 */
type RawCombatant = {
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
type RendererVideo = Metadata & {
  videoName: string;
  mtime: number;
  videoSource: string;
  isProtected: boolean;
  multiPov: RendererVideo[];
  uniqueId: string;
};

enum EDeviceType {
  audioInput = 'audioInput',
  audioOutput = 'audioOutput',
  videoInput = 'videoInput',
}

interface IOBSDevice {
  id: string;
  description: string;
}

interface IDevice {
  id: string;
  type: EDeviceType;
  description: string;
}

enum AudioSourceType {
  OUTPUT = 'wasapi_output_capture',
  INPUT = 'wasapi_input_capture',
  PROCESS = 'wasapi_process_output_capture',
}

type AudioSource = {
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

/**
 * If we should be showing a certain page.
 */
enum Pages {
  'None',
  'SceneEditor',
  'Settings',
  'CCStats',
}

/**
 * The state of the frontend.
 */
type AppState = {
  page: Pages;
  category: VideoCategory;
  selectedVideos: RendererVideo[];
  multiPlayerMode: boolean;
  viewpointSelectionOpen: boolean;
  videoFilterTags: Tag[];
  dateRangeFilter: DateValueType;
  videoFullScreen: boolean;
  playing: boolean;
  language: Language;
  diskStatus: DiskStatus;
  drawerOpen: boolean;
  preferredViewpoint: string;
};

type TPreviewPosition = {
  width: number;
  height: number;
  xPos: number;
  yPos: number;
};

enum DeviceType {
  INPUT,
  OUTPUT,
  PROCESS,
}

enum EncoderType {
  HARDWARE,
  SOFTWARE,
}

type Encoder = {
  name: string;
  value: string;
  type: EncoderType;
};

type BaseConfig = {
  storagePath: string;
  maxStorage: number;
  obsPath: string;
  obsOutputResolution: string;
  obsFPS: number;
  obsQuality: string;
  obsRecEncoder: string;
  iinactLogPath: string;
  recordCrystallineConflict: boolean;
  recordRaids: boolean;
};

type ObsVideoConfig = {
  obsCaptureMode: string;
  monitorIndex: number;
  captureCursor: boolean;
  forceSdr: boolean;
  videoSourceScale: number;
  videoSourceXPosition: number;
  videoSourceYPosition: number;
};

type ObsOverlayConfig = {
  chatOverlayEnabled: boolean;
  chatOverlayOwnImage: boolean;
  chatOverlayOwnImagePath: string;
  chatOverlayScale: number;
  chatOverlayXPosition: number;
  chatOverlayYPosition: number;
  chatOverlayCropX: number;
  chatOverlayCropY: number;
};

type ObsAudioConfig = {
  audioSources: AudioSource[];
  obsAudioSuppression: boolean;
  obsForceMono: boolean;
  pushToTalk: boolean;
  pushToTalkKey: number;
  pushToTalkMouseButton: number;
  pushToTalkModifiers: string;
};

enum DeathMarkers {
  NONE = 'None',
  OWN = 'Own',
  ALL = 'All',
}

enum LimitBreakMarkers {
  NONE = 'None',
  OWN = 'Own',
  TEAM = 'Team',
  ALL = 'All',
}

enum MarkerColors {
  WIN = 'rgba(30, 255, 0, 1)',
  LOSS = 'rgba(255, 0, 0, 1)',
  ENCOUNTER = 'rgba(163, 53, 238, 1)',
  LB_OWN = 'rgba(250, 204, 21, 1)',
  LB_TEAM = 'rgba(56, 189, 248, 1)',
  LB_ENEMY = 'rgba(251, 113, 133, 1)',
  EVENT = 'rgba(192, 132, 252, 1)',
}

type VideoMarker = {
  time: number;
  duration: number;
  text: string;
  color: string;
  kind?: 'death' | 'kill' | 'lb' | 'event';
  team?: 'own' | 'friendly' | 'enemy' | 'neutral';
  ghosted?: boolean;
};

type SliderMark = {
  value: number;
  label: JSX.Element;
};

type DiskStatus = {
  usage: number;
  limit: number;
};

interface IBrowserWindow {
  webContents: {
    send: (channel: string) => void;
  };
}

export interface ISettingsSubCategory {
  nameSubCategory: string;
  codeSubCategory?: string;
  parameters: TObsFormData;
}

export type TObsStringList = { value: string }[];

export interface IObsFont {
  face?: string;
  flags?: number;
  size?: number;
  path?: string;
  style?: string;
}

export declare type TObsValue =
  | number
  | string
  | boolean
  | IObsFont
  | TObsStringList;

export declare type TObsType =
  | 'OBS_PROPERTY_BOOL'
  | 'OBS_PROPERTY_INT'
  | 'OBS_PROPERTY_LIST'
  | 'OBS_PROPERTY_PATH'
  | 'OBS_PROPERTY_FILE'
  | 'OBS_PROPERTY_EDIT_TEXT'
  | 'OBS_PROPERTY_TEXT'
  | 'OBS_PROPERTY_UINT'
  | 'OBS_PROPERTY_COLOR'
  | 'OBS_PROPERTY_DOUBLE'
  | 'OBS_PROPERTY_FLOAT'
  | 'OBS_PROPERTY_SLIDER'
  | 'OBS_PROPERTY_FONT'
  | 'OBS_PROPERTY_EDITABLE_LIST'
  | 'OBS_PROPERTY_BUTTON'
  | 'OBS_PROPERTY_BITMASK'
  | 'OBS_INPUT_RESOLUTION_LIST';

export interface IObsInput<TValueType> {
  value: TValueType;
  currentValue?: TValueType;
  name: string;
  description: string;
  showDescription?: boolean;
  enabled?: boolean;
  visible?: boolean;
  masked?: boolean;
  type: TObsType;
}

export interface IObsListOption<TValue> {
  description: string;
  value: TValue;
}

export interface IObsListInput<TValue> extends IObsInput<TValue> {
  options: IObsListOption<TValue>[];
}

export declare type TObsFormData = (
  | IObsInput<TObsValue>
  | IObsListInput<TObsValue>
)[];

type ObsSourceCallbackInfo = {
  name: string;
  width: number;
  height: number;
  flags: number;
};

type ObsVolmeterCallbackInfo = {
  sourceName: string;
  magnitude: number[];
  peak: number[];
  inputPeak: number[];
};

enum SceneItem {
  OVERLAY = 'Overlay',
  GAME = 'Game',
}

enum SceneInteraction {
  NONE,
  MOVE,
  SCALE,
}

type BoxDimensions = {
  x: number;
  y: number;
  width: number;
  height: number;
  cropLeft: number;
  cropRight: number;
  cropTop: number;
  cropBottom: number;
};

enum VideoSourceName {
  WINDOW = 'XIVRecorder Window Capture',
  GAME = 'XIVRecorder Game Capture',
  MONITOR = 'XIVRecorder Monitor Capture',
  OVERLAY = 'XIVRecorder Chat Overlay',
}

enum AudioSourcePrefix {
  SPEAKER = 'XIVRecorder Speaker Capture',
  MIC = 'XIVRecorder Mic Capture',
  PROCESS = 'XIVRecorder Process Capture',
}

enum FFXIVProcessEvent {
  STARTED = 'ffxivProcessStart',
  STOPPED = 'ffxivProcessStop',
}

enum SoundAlerts {
  MANUAL_RECORDING_ERROR = 'manual-recording-error',
  MANUAL_RECORDING_START = 'manual-recording-start',
  MANUAL_RECORDING_STOP = 'manual-recording-stop',
}

export {
  RecStatus,
  SaveStatus,
  PlayerDeathType,
  VideoPlayerSettings,
  FileSortDirection,
  OurDisplayType,
  NumberKeyToStringValueMapType,
  StringKeyToNumberValueMapType,
  FileInfo,
  FileFinderCallbackType,
  VideoQueueItem,
  Metadata,
  RendererVideo,
  EDeviceType,
  IOBSDevice,
  IDevice,
  AudioSourceType,
  AppState,
  RawCombatant,
  PvpStatsMatch,
  PvpStatsPlayer,
  PvpStatsTeam,
  PvpStatsRank,
  PvpStatsTimeline,
  PvpStatsLimitBreak,
  PvpStatsSnapshot,
  PvpStatsKill,
  CCLogDeath,
  CCLogShieldStat,
  CCLogUses,
  CCLogActions,
  CCReplay,
  CCReplayActor,
  CCReplayEvent,
  PvpStatsMapEvent,
  PvpStatsArenaEvent,
  PvpStatsMarker,
  PvpStatsPickup,
  PvpStatsProgressPoint,
  PvpStatsKeyCasts,
  PvpStatsActionSummary,
  PvpStatsStatus,
  LimitBreakMarkers,
  TPreviewPosition,
  DeviceType,
  Pages,
  EncoderType,
  Encoder,
  BaseConfig,
  ObsVideoConfig,
  ObsOverlayConfig,
  ObsAudioConfig,
  DeathMarkers,
  VideoMarker,
  MarkerColors,
  MicStatus,
  ErrorReport,
  Crashes,
  SliderMark,
  DiskStatus,
  IBrowserWindow,
  ObsSourceCallbackInfo,
  ObsVolmeterCallbackInfo,
  VideoSourceName,
  AudioSource,
  AudioSourcePrefix,
  SceneItem,
  SceneInteraction,
  BoxDimensions,
  FFXIVProcessEvent,
  SoundAlerts,
  ActivityStatus,
};
