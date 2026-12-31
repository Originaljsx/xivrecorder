/** Applies the settings to OBS and the log reader. */
import { app, powerMonitor } from 'electron';
import {
  getSetting,
  getSettings,
  setSetting,
  type Settings,
} from '../config/settings';
import { watchLog } from '../parsing/logWatcher';
import { oneAtATime } from '../utils/async';
import { isGameRunning, startGameWatch, stopGameWatch } from './game';
import { linkAllVideos } from './pvpStats';
import * as recorder from './recorder';
import { forceEndActivity } from './recording';
import { bufferPath, checkFolders, migrateEncoder } from './setup';
import { setState, state } from './status';
import { refreshVideos } from './videos';

const onGameChange = async (running: boolean) => {
  if (running) {
    recorder.attachToGame();
    recorder.configureAudio();
    await recorder.startBuffer();
    return;
  }
  if (state.activity) void forceEndActivity();
  else await recorder.forceStop(3).catch(() => {});
  recorder.stopWindowSearch();
  recorder.removeAudioSources();
};

let log: { dir: string; stop: () => void } | undefined;

/** Kept if the folder is the same, so a match in progress isn't lost. */
const configureLog = () => {
  const { iinactLogPath, recordCrystallineConflict, recordRaids } =
    getSettings();
  const wanted = recordCrystallineConflict || recordRaids;
  if (wanted && log?.dir === iinactLogPath) return;
  log?.stop();
  log = wanted
    ? {
        dir: iinactLogPath,
        stop: watchLog(iinactLogPath, () => {
          if (isGameRunning()) void recorder.startBuffer();
        }),
      }
    : undefined;
};

const configureBase = async (startup: boolean) => {
  setState({ reconfiguring: true });
  try {
    migrateEncoder();
    await checkFolders();
    await recorder.configureBase(bufferPath(), startup);
    Object.assign(state, { activity: undefined, overrunning: false });
    configureLog();
    startGameWatch(onGameChange);
    state.configError = undefined;
  } catch (error) {
    console.error('[Settings] Could not apply', error);
    state.configError = String(error);
  }
  setState({ reconfiguring: false });
};

export const startup = async () => {
  await configureBase(true);
  recorder.configureVideo();
  void linkAllVideos();
  powerMonitor.on('suspend', () => {
    console.info('[Main] Going to sleep');
    setState({ activity: undefined, overrunning: false });
    stopGameWatch();
    void recorder.forceStop().catch(() => {});
  });
  powerMonitor.on('resume', async () => {
    console.info('[Main] Waking up');
    await recorder.forceStop(3).catch(() => {});
    startGameWatch(onGameChange);
  });
};

const queue = oneAtATime();

const reconfigureBase = () =>
  queue(async () => {
    await recorder.forceStop(3).catch(() => {});
    await configureBase(false);
    await refreshVideos();
    void linkAllVideos();
  });

/** What to do when one of the settings is changed. */
const ON_CHANGE: [() => unknown, (keyof Settings)[]][] = [
  [
    reconfigureBase,
    [
      'storagePath',
      'separateBufferPath',
      'bufferStoragePath',
      'maxStorage',
      'iinactLogPath',
      'recordCrystallineConflict',
      'recordRaids',
      'linkPvpStats',
      'obsOutputResolution',
      'obsFPS',
      'obsQuality',
      'obsRecEncoder',
    ],
  ],
  [
    recorder.configureVideo,
    ['obsCaptureMode', 'monitorIndex', 'captureCursor', 'forceSdr'],
  ],
  [
    recorder.configureOverlay,
    ['chatOverlayEnabled', 'chatOverlayOwnImage', 'chatOverlayOwnImagePath'],
  ],
  [
    recorder.configureAudio,
    [
      'pushToTalk',
      'pushToTalkKey',
      'pushToTalkMouseButton',
      'pushToTalkModifiers',
      'pushToTalkReleaseDelay',
    ],
  ],
  [recorder.configureAudioFilters, ['obsForceMono', 'obsAudioSuppression']],
  [
    () => app.setLoginItemSettings({ openAtLogin: getSetting('startUp') }),
    ['startUp'],
  ],
];

const timers = new Map<() => unknown, NodeJS.Timeout>();

/** Waits a moment, in case more is changed. */
const changed = (key: keyof Settings) => {
  for (const [action, keys] of ON_CHANGE) {
    if (!keys.includes(key)) continue;
    clearTimeout(timers.get(action));
    timers.set(action, setTimeout(action, 500));
  }
};

export const changeSetting = <K extends keyof Settings>(
  key: K,
  value: Settings[K],
) => {
  setSetting(key, value);
  changed(key);
};
