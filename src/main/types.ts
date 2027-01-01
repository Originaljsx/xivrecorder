import type { Match, MatchTimeline } from 'ccstats/types';
import { VideoCategory } from '../types/VideoCategory';

export type RecorderStatus =
  | { kind: 'off' }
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

export type FrameCounts = {
  rendered: number;
  /** Not rendered in time, when the GPU is overloaded. */
  missed: number;
  encoded: number;
  /** Not encoded in time, when the encoder is overloaded. */
  skipped: number;
};

export type RecorderPerformance = {
  fps: number;
  targetFps: number;
  /** Average time to render a frame. */
  renderMs: number;
  /** Since the recording started, or the buffer if there is none. */
  frames: FrameCounts;
  /** One per second, oldest first. */
  history: { fps: number; renderMs: number; frames: FrameCounts }[];
};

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
  /** CC, from PvpStats. Only saved by versions up to 0.2.86. */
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

/** From tools/pvpstats-export. The actions don't have everything. */
export type PvpStatsMatch = Match;
export type PvpStatsTimeline = MatchTimeline;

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
