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
  /** How the result was determined (CC): pvpstats | crystal | unknown. */
  resultSource?: string;
  /** CC: the local player's team name (Astra/Umbra), once linked to PvpStats. */
  localTeam?: string;
  /** CC: the winning team name (Astra/Umbra), once linked to PvpStats. */
  winner?: string;
  /** CC: scoreboard imported from the PvpStats Dalamud plugin. */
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
  /** Size of the video file on disk in bytes, recorded when saved. */
  size?: number;
  /** The OBS encoder the video was recorded with. */
  encoder?: string;
  protected?: boolean;
  appVersion?: string;
};

/**
 * One player's line on a Crystalline Conflict scoreboard, as exported from
 * the PvpStats plugin's database by tools/pvpstats-export.
 */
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
  /** Seconds (team total). */
  timeOnCrystal?: number;
};

type PvpStatsRank = {
  tier: string;
  riser: number;
  stars: number;
  credit: number;
};

/** How a player was at a moment, as the plugin kept it. */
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
  /** Epoch ms of cast. */
  timestamp: number;
  /** Epoch ms of impact (absent if ghosted). */
  effectTimestamp?: number;
  actor: string;
  actorWorld: string;
  targets: string[];
  ghosted: boolean;
  /** By player name: when it was cast, and when it landed. */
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

/** A medicine kit picked up off the ground, from the plugin's replay. */
type PvpStatsPickup = {
  /** Epoch ms on the plugin's clock. */
  timestamp: number;
  player: string;
  playerWorld?: string;
  /** Where the player was standing, in game coordinates (x east, z south). */
  x: number;
  z: number;
};

/**
 * An arena event from the plugin: an eruption, turbulence, the pneumatic
 * parade, a heat wave or a sandpit creature. `kind` is the plugin's
 * ArenaEventKind name.
 */
type PvpStatsArenaEvent = {
  /** Epoch ms on the plugin's clock. */
  timestamp: number;
  kind: string;
  /** Character names it affected, if it singles any out. */
  players: string[];
  /** Hardcore stacks for a bomb core, damage each for the Sabotender. */
  value: number;
};

/**
 * Something an arena event put on the map, from the plugin's replay. `kind`
 * is the plugin's ReplayMarkerKind name.
 */
type PvpStatsMarker = {
  kind: string;
  /** The action, for a cast. */
  id: number;
  /** Epoch ms first and last seen; for a cast, when it starts and lands. */
  start: number;
  end: number;
  /** Game coordinates (x east, z south). */
  x: number;
  z: number;
  /** For things that move: epoch ms, x, z, repeated. */
  path?: number[];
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
  /** Several related actions put together: which of ACTION_SETS. */
  set?: number;
  casts: number;
  targets: number;
  impacts: number;
  damage: number;
  heal: number;
  statusHits: number;
  statusMisses: number;
};

/**
 * A knockout as seen in the IINACT network log, used for what PvpStats does
 * not record: the victim's MP while still alive and their Guard cooldown.
 */
type CCLogDeath = {
  /** Character name (the log has no home world). */
  name: string;
  /** Epoch ms of the killing blow (or of the death line if none was seen). */
  t: number;
  /** Last MP seen while the victim still had HP, if any. */
  mp?: number;
  /** Seconds between the victim's last Guard cast and the death, if < 30. */
  guardAgo?: number;
};

/**
 * One player's shields (barriers) in a match, from the IINACT log. All
 * amounts are HP, accurate to about 1% of the shielded player's max HP.
 */
type CCLogShieldStat = {
  /** Shield this player put on anyone, themselves included. */
  given: number;
  /** Of `given`, what went on to absorb damage. */
  effective: number;
  /** Damage shields absorbed for this player, whoever cast them. */
  absorbed: number;
  /** Damage this player dealt that enemy shields absorbed. */
  blocked: number;
  /** Action name -> [given, effective, times cast]. */
  by: Record<string, [number, number, number]>;
  /**
   * Damage this player's mitigation prevented, on anyone: their own Guard,
   * a Phalanx on the party, a Horrid Roar on an enemy. Direct hits only.
   */
  mitigated?: number;
  /** Status name -> damage it prevented. */
  mitigatedBy?: Record<string, number>;
  /** Of `mitigated`, what Guard (whole or halved) prevented. */
  mitigatedGuard?: number;
  /** The names in `mitigatedBy` that are Guard. */
  mitigatedGuardNames?: string[];
  /**
   * Extra damage other players dealt because of this player's damage
   * amplifications (Toxikon on an enemy, Embolden on an ally and so on).
   */
  amplified?: number;
  /** Status name -> its part of `amplified`. */
  amplifiedBy?: Record<string, number>;
  /**
   * Action or status name -> HP it restored for the scoreboard's HP
   * Restored. Adds up to the game's number, give or take.
   */
  healedBy?: Record<string, number>;
  /** The same without overheal. */
  healedEffectiveBy?: Record<string, number>;
  /**
   * Status name -> healing on other players that this player's healing
   * reductions (Sole Survivor, Biolytic, Clawed Muse) took away.
   */
  healingReducedBy?: Record<string, number>;
  /** What Recuperate and Standard-issue Elixir restored. */
  healedRecuperate?: number;
  /** The names in `healedBy` that are Recuperate and the Elixir. */
  healedRecuperateNames?: string[];
};

/**
 * Defensive cooldowns and crowd control in a match, from the IINACT log,
 * for the timeline. Each event is
 * [epoch ms, action id, kind, actor, control status id, ...targets] where
 * actor and targets index `names` (character names, no home world) and
 * kind is 0 defensive, 1 crowd control, 2 bind or heavy, 3 Guard or Purify.
 */
type CCLogActions = {
  names: string[];
  ev: number[][];
};

/**
 * One combatant in a Crystalline Conflict replay. Tracks are flat number
 * arrays to keep the payload small; times are ms since the replay's `t0`.
 */
type CCReplayActor = {
  /** Log entity id, e.g. "1006007A". */
  id: string;
  name: string;
  kind: 'player' | 'crystal';
  /** Game ClassJob id, when the log showed it. */
  job?: number;
  /** [t, x, y, z, heading] per sample. x east, y south, z up. */
  pos: number[];
  /** [t, hp, maxHp, mp] per sample. */
  vit: number[];
  /** [t, percent of max HP] per change of the shield. */
  shield?: number[];
  /** [t, actorIndex] per target change; -1 for no / unknown target. */
  tgt: number[];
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
  | { t: number; k: 'a'; s: number; id: number; n: string; g: number[][] }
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
    }
  | { t: number; k: 'r'; s: number; id: number }
  | { t: number; k: 'p'; s: number; id: number; x: number; y: number };

/**
 * Everything needed to play a Crystalline Conflict match back, read from the
 * IINACT network log. Clock times are the log's (game server) clock.
 */
type CCReplay = {
  v: number;
  /** TerritoryType row id. */
  zone: number;
  zoneName: string;
  /** Epoch ms that track / event times are relative to. */
  t0: number;
  /** ms since t0 of the last sample. */
  length: number;
  /** ms since t0 when the gates opened / the match ended, if seen. */
  start?: number;
  end?: number;
  actors: CCReplayActor[];
  events: CCReplayEvent[];
};

/**
 * Full timeline and action analytics exported from PvpStats' `cctimeline`
 * collection for a single Crystalline Conflict match.
 */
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
  /** Missing for matches recorded before the plugin kept these. */
  pickups?: PvpStatsPickup[];
  arenaEvents?: PvpStatsArenaEvent[];
  markers?: PvpStatsMarker[];
  /** Player name -> epoch ms and percent, repeated. */
  limitGauge?: Record<string, number[]>;
};

/**
 * A completed Crystalline Conflict match from PvpStats.
 */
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
  /**
   * Muted sources stay in the scene but are recorded silent. The volume is
   * kept so unmuting restores it. Undefined means not muted.
   */
  muted?: boolean;
  /**
   * Bitmask of the OBS audio tracks this source is mixed into. There are
   * exactly six tracks; track 1 is the one played back in the app. Undefined
   * means track 1 only.
   */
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
