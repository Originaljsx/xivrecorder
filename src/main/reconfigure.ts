/** Applies the settings to OBS and the log reader. */
import { app, powerMonitor } from 'electron';
import { uIOhook, type UiohookEvent } from 'uiohook-napi';
import {
  getSetting,
  getSettings,
  setSetting,
  type Settings,
} from '../config/settings';
import { watchLog } from '../parsing/logWatcher';
import { oneAtATime } from '../utils/async';
import { isGameRunning, startGameWatch, stopGameWatch } from './game';
import { hotkeyMatches, isChoosingHotkey } from './hotkeys';
import * as recorder from './recorder';
import { forceEndActivity, toggleManualRecording } from './recording';
import {
  bufferPath,
  checkFolders,
  migrateEncoder,
  setDefaultEncoder,
  setDefaultStoragePath,
} from './setup';
import { setState, state } from './status';
import { send } from './window';
import { refreshVideos } from './videos';
import { setAsleep } from './window';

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
  const { iinactLogPath, recording, recordCrystallineConflict, recordRaids } =
    getSettings();
  const wanted = recording && (recordCrystallineConflict || recordRaids);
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

/** Windows repeats keydown while a key is held. */
let heldKey: number | undefined;

const onKeyDown = (event: UiohookEvent) => {
  if (isChoosingHotkey() || event.keycode === heldKey) return;
  if (!hotkeyMatches(event, 'manualRecord')) return;
  heldKey = event.keycode;
  void toggleManualRecording();
};

const onKeyUp = (event: UiohookEvent) => {
  if (event.keycode === heldKey) heldKey = undefined;
};

const listenForHotkey = () => {
  uIOhook.off('keydown', onKeyDown);
  uIOhook.on('keydown', onKeyDown);
  uIOhook.off('keyup', onKeyUp);
  uIOhook.on('keyup', onKeyUp);
  uIOhook.start();
};

/** OBS only starts once recording is turned on. */
const startRecorder = async () => {
  const isNew = getSetting('firstTimeSetup');
  if (isNew) setDefaultStoragePath();
  recorder.initObs();
  if (isNew) {
    setDefaultEncoder();
    setSetting('firstTimeSetup', false);
    send('settings', getSettings());
  }
  listenForHotkey();
  await configureBase(true);
  recorder.configureVideo();
};

const stopRecorder = async () => {
  uIOhook.stop();
  if (state.activity) await forceEndActivity();
  else await recorder.forceStop(3).catch(() => {});
  stopGameWatch();
  recorder.removeVideo();
  recorder.removeAudioSources();
  configureLog();
  setState({ configError: undefined });
};

export const startup = async () => {
  if (getSetting('recording')) await startRecorder();
  powerMonitor.on('suspend', () => {
    if (!getSetting('recording')) return;
    console.info('[Main] Going to sleep');
    setAsleep(true);
    setState({ activity: undefined, overrunning: false });
    stopGameWatch();
    void recorder.forceStop().catch(() => {});
  });
  powerMonitor.on('resume', async () => {
    if (!getSetting('recording')) return;
    console.info('[Main] Waking up');
    setAsleep(false);
    await recorder.forceStop(3).catch(() => {});
    startGameWatch(onGameChange);
  });
};

const queue = oneAtATime();

const reconfigureBase = () =>
  queue(async () => {
    // It could start OBS again in the middle of this.
    stopGameWatch();
    recorder.stopWindowSearch();
    recorder.removeAudioSources();
    await recorder.forceStop(3).catch(() => {});
    await configureBase(false);
    await refreshVideos();
  });

const switchRecording = () =>
  queue(async () => {
    if (getSetting('recording')) await startRecorder();
    else await stopRecorder();
    await refreshVideos();
  });

/** What to do when one of the settings is changed. */
const ON_CHANGE: [() => unknown, (keyof Settings)[]][] = [
  [switchRecording, ['recording']],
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
  // Everything else is for OBS, and set when it starts.
  const isOn = getSetting('recording');
  if (!isOn && !['recording', 'startUp'].includes(key)) return;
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
