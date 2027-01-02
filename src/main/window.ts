import type { BrowserWindow } from 'electron';
import type { Settings } from '../config/settings';
import type { GameCrystal, GameKit, GameResults } from 'ccstats/data/results';
import type {
  DiskStatus,
  ErrorReport,
  MicStatus,
  RecorderStatus,
  RendererVideo,
  SoundAlerts,
} from './types';

/** Sent to the window, with their arguments. */
export type Events = {
  settings: [Settings];
  status: [RecorderStatus];
  micStatus: [MicStatus];
  saving: [boolean];
  errorReport: [ErrorReport];
  diskStatus: [DiskStatus];
  videos: [RendererVideo[]];
  updateAvailable: [];
  /** From ACT, for the stats. */
  gameSeen: [GameResults | GameKit | GameCrystal];
  playAudio: [SoundAlerts];
  focus: [boolean];
  pausePlayer: [];
  redrawPreview: [];
  initCropSliders: [];
  /** Source and level, 0 to 1. */
  volmeter: [string, number];
};

let window: BrowserWindow | undefined;

/** Undefined on shutdown. */
export const getWindow = () =>
  window && !window.isDestroyed() ? window : undefined;

export const setWindow = (w: BrowserWindow) => {
  window = w;
};

export const send = <E extends keyof Events>(event: E, ...args: Events[E]) =>
  getWindow()?.webContents.send(event, ...args);

/** The window needs a moment after a change in OBS. */
export const redrawPreview = () => setTimeout(() => send('redrawPreview'), 100);

let asleep = false;
let wakeTimer: NodeJS.Timeout | undefined;

/** OBS always fails when Windows sleeps, and needs a minute after that. */
export const setAsleep = (sleeping: boolean) => {
  clearTimeout(wakeTimer);
  if (sleeping) asleep = true;
  else wakeTimer = setTimeout(() => (asleep = false), 60_000);
};

/** Shown in the window, so the user knows something went wrong. */
export const reportError = (error: unknown) => {
  console.error('[Main] Error report:', String(error));
  if (asleep) return;
  send('errorReport', { date: new Date(), reason: String(error) });
};
