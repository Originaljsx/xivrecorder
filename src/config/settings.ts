import ElectronStore from 'electron-store';
import { isDeepStrictEqual } from 'util';
import { AudioSourceType, type AudioSource } from '../main/types';
import type { Language } from '../localisation/translations';

const audioSources: AudioSource[] = [
  {
    id: 'XIVRecorder Audio Source 1',
    friendly: 'default',
    device: 'default',
    volume: 1,
    type: AudioSourceType.OUTPUT,
    tracks: 1,
  },
];

const DEFAULTS = {
  /** Off only keeps the stats. */
  recording: false,
  storagePath: '',
  separateBufferPath: false,
  bufferStoragePath: '',
  /** Of ACT or IINACT. */
  iinactLogPath: '',
  /** In GB, 0 for no limit. */
  maxStorage: 50,
  monitorIndex: 0,
  selectedCategory: 1,
  audioSources,
  startUp: false,
  startMinimized: false,
  obsOutputResolution: '1920x1080',
  obsFPS: 60,
  obsForceMono: false,
  obsQuality: 'High',
  obsCaptureMode: 'game_capture',
  obsRecEncoder: 'obs_x264',
  recordCrystallineConflict: true,
  recordRaids: true,
  linkPvpStats: true,
  captureCursor: false,
  minimizeOnQuit: false,
  minimizeToTray: false,
  chatOverlayEnabled: false,
  chatOverlayOwnImage: false,
  chatOverlayOwnImagePath: '',
  chatOverlayScale: 1,
  chatOverlayXPosition: 0,
  chatOverlayYPosition: 0,
  chatOverlayCropX: 0,
  chatOverlayCropY: 0,
  /** Index in DeathMarkers. */
  deathMarkers: 0,
  /** Index in LimitBreakMarkers. */
  limitBreakMarkers: 3,
  matchEventMarkers: true,
  pushToTalk: false,
  pushToTalkKey: 0,
  pushToTalkMouseButton: 0,
  /** Comma separated: alt, ctrl, shift, win */
  pushToTalkModifiers: '',
  /** ms */
  pushToTalkReleaseDelay: 400,
  obsAudioSuppression: false,
  language: 'English' as Language,
  hideEmptyCategories: false,
  hardwareAcceleration: true,
  forceSdr: false,
  videoSourceScale: 1,
  videoSourceXPosition: 0,
  videoSourceYPosition: 0,
  manualRecord: false,
  manualRecordHotKey: 0,
  manualRecordHotKeyModifiers: '',
  manualRecordSoundAlert: false,
  firstTimeSetup: true,
};

export type Settings = typeof DEFAULTS;

const store = new ElectronStore<Partial<Settings>>({ name: 'config-v1' });

const isKey = (key: string): key is keyof Settings => key in DEFAULTS;

for (const key of Object.keys(store.store)) {
  // @ts-expect-error Settings of older versions aren't in the type.
  if (!isKey(key)) store.delete(key);
}

// Versions before this setting always recorded.
if (store.get('recording') === undefined) {
  store.set('recording', store.get('firstTimeSetup') === false);
}

export const getSetting = <K extends keyof Settings>(key: K): Settings[K] =>
  store.get(key) ?? DEFAULTS[key];

export const setSetting = <K extends keyof Settings>(
  key: K,
  value: Settings[K],
) => {
  if (isDeepStrictEqual(getSetting(key), value)) return;
  console.info('[Settings] Changed', key, value);
  store.set(key, value);
};

export const getSettings = (): Settings => {
  const saved = Object.entries<unknown>(store.store).filter(
    ([, v]) => v !== null,
  );
  return { ...DEFAULTS, ...Object.fromEntries(saved) };
};
