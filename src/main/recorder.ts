/**
 * OBS. It records to a buffer whenever the game is open, which then becomes the
 * start of a real recording, since the log only shows that something started
 * after it did.
 */
import { EventEmitter, once } from 'events';
import fs from 'fs';
import path from 'path';
import noobs, {
  type ObsData,
  type SceneItemPosition,
  type Signal,
} from 'noobs';
import { uIOhook } from 'uiohook-napi';
import { getSetting, getSettings, setSetting } from '../config/settings';
import { oneAtATime, withTimeout } from '../utils/async';
import { defaultAudioTrack } from './constants';
import { exists, getSortedFiles, takeOwnership, tryUnlink } from './files';
import { isGameRunning } from './game';
import { hotkeyMatches } from './hotkeys';
import { ENCODERS, isHighRes } from './obsEnums';
import { getAssetPath, unpacked } from './paths';
import {
  getPerformance,
  logPerformance,
  measureRecording,
  startMeasuring,
  stopMeasuring,
} from './performance';
import { parseResolution } from './resolution';
import { setState, state } from './status';
import {
  AudioSourceType,
  SceneItem,
  type AudioSource,
  type BoxDimensions,
} from './types';
import { getWindow, redrawPreview, reportError, send } from './window';

let initialized = false;

/** Names of the sources in OBS. */
const sources: Partial<Record<SceneItem, string>> = {};
let audioSources: AudioSource[] = [];

/** 'start' and 'deactivate' */
const signals = new EventEmitter();

const onSignal = (signal: Signal) => {
  if (signal.type === 'volmeter' && signal.value !== undefined) {
    send('volmeter', signal.id, signal.value);
    return;
  }
  console.info('[Recorder] Signal', signal);
  if (signal.type === 'source') {
    // The size of a source changed, e.g. because the game was resized.
    send('redrawPreview');
    send('initCropSliders');
  } else if (signal.id === 'start' || signal.id === 'deactivate') {
    const active = signal.id === 'start';
    if (active) startMeasuring();
    else stopMeasuring();
    setState({ obsActive: active });
    signals.emit(signal.id);
  }
};

/** The window must exist, for the preview. */
export const initObs = () => {
  if (initialized) return;
  const window = getWindow();
  if (!window) throw new Error('No window');
  const dev = process.env.NODE_ENV === 'development';
  const appDir = dev ? '../../release/app' : '../..';
  const logs = dev ? './logs' : '../../dist/main/logs';
  noobs.Init(
    unpacked(path.resolve(__dirname, appDir, 'node_modules/noobs/dist')),
    unpacked(path.resolve(__dirname, logs)),
    onSignal,
  );
  noobs.SetBuffering(true, 60, 1024);
  noobs.InitPreview(window.getNativeWindowHandle());
  noobs.SetDrawSourceOutline(true);
  sources[SceneItem.OVERLAY] = noobs.CreateSource(
    'XIVRecorder Chat Overlay',
    'image_source',
  );
  initialized = true;
  console.info('[Recorder] OBS initialized');
};

export const shutdownObs = () => {
  stopMeasuring();
  if (initialized) noobs.Shutdown();
  initialized = false;
};

// Recording

const queue = oneAtATime();

/** Tells the user if it fails. */
const queued = <T>(task: () => Promise<T>) =>
  queue(async () => {
    try {
      if (!initialized) throw new Error('OBS not initialized');
      return await task();
    } catch (error) {
      reportError(error);
      throw error;
    }
  });

/** Never rejects. */
export const startBuffer = () =>
  queued(async () => {
    if (state.obsActive) return;
    const started = once(signals, 'start');
    noobs.StartBuffer();
    await withTimeout(started, 30, 'Failed to start');
  }).catch(() => undefined);

/** Turns the buffer into a recording that starts `offset` seconds ago. */
export const startRecording = (offset: number) =>
  queued(() => {
    if (!state.obsActive) throw new Error('Buffer not started');
    noobs.StartRecording(Math.round(offset));
    measureRecording(Math.round(offset));
    return Promise.resolve();
  });

/** Returns the file, or null if nothing was being recorded. */
export const stop = () =>
  queued(async () => {
    if (!state.obsActive) return null;
    const stopped = once(signals, 'deactivate');
    logPerformance();
    noobs.StopRecording();
    try {
      await withTimeout(stopped, 60, 'Failed to stop');
    } catch {
      reportError(
        'Failed to stop OBS cleanly. This may lead to miscut videos and is typically a symptom of encoder overload.',
      );
      noobs.ForceStopRecording();
      await withTimeout(stopped, 3, 'Failed to recover by force stopping');
    }
    // An MKV can be used even if it wasn't stopped cleanly.
    return noobs.GetLastRecording();
  });

/**
 * Discards the recording. When Windows goes to sleep the signal may only come
 * once it wakes up, so don't use a timeout there.
 */
export const forceStop = (timeoutSeconds?: number) =>
  queued(async () => {
    if (!state.obsActive) return;
    const stopped = once(signals, 'deactivate');
    noobs.ForceStopRecording();
    await (timeoutSeconds
      ? withTimeout(stopped, timeoutSeconds, 'Failed to force stop')
      : stopped);
  });

// Settings that need OBS to be stopped

const getEncoders = () => {
  if (!initialized) throw new Error('OBS not initialized');
  return noobs.ListVideoEncoders().filter((e) => e !== 'none');
};

/**
 * No AV1, since playing it needs hardware acceleration. AMD last, since it can
 * be an integrated GPU that isn't fast enough.
 */
export const getDefaultEncoder = (): string => {
  const available = getEncoders();
  const { NVENC_H264, QSV_H264, AMD_H264, OBS_X264 } = ENCODERS;
  if (isHighRes(getSetting('obsOutputResolution'))) return OBS_X264;
  const hardware = [NVENC_H264, QSV_H264, AMD_H264];
  return hardware.find((e) => available.includes(e)) ?? OBS_X264;
};

const CQP = new Map([
  ['Ultra', 22],
  ['High', 26],
  ['Moderate', 30],
  ['Low', 34],
]);

const encoderSettings = (encoder: string, quality: string): ObsData => {
  const cqp = CQP.get(quality);
  if (!cqp) throw new Error('Unrecognised quality');
  // A keyframe each second, so videos can be cut there without re-encoding.
  const keyint_sec = 1;
  if (encoder === ENCODERS.OBS_X264) {
    return { keyint_sec, rate_control: 'CRF', crf: cqp };
  }
  const { NVENC_AV1, AMD_AV1 } = ENCODERS;
  const av1 = encoder === NVENC_AV1 || encoder === AMD_AV1;
  return { keyint_sec, rate_control: 'CQP', cqp: av1 ? cqp - 2 : cqp };
};

export const cleanBuffer = async (dir: string) => {
  const files = await getSortedFiles(dir, /\.(mp4|mkv)$/);
  await Promise.all(files.map((f) => tryUnlink(f.name)));
};

export const configureBase = async (dir: string, startup: boolean) => {
  if (state.obsActive) throw new Error('OBS must be offline to reconfigure');
  const { obsFPS, obsOutputResolution, obsQuality } = getSettings();
  const size = parseResolution(obsOutputResolution);
  if (!size) throw new Error(`Invalid resolution: ${obsOutputResolution}`);
  const { width, height } = size;
  const canvas = noobs.GetPreviewInfo();
  noobs.ResetVideoContext(obsFPS, width, height);
  const resized =
    canvas.canvasWidth !== width || canvas.canvasHeight !== height;
  // OBS scales the sources then, so set them again.
  if (resized && !startup) configureVideo();

  if (!(await exists(dir))) {
    await fs.promises.mkdir(dir);
    await takeOwnership(dir, 'buffer');
  }
  await cleanBuffer(dir);
  // Unlike an MP4, an MKV isn't lost on a crash.
  noobs.SetRecordingCfg(path.normalize(dir), 'mkv');

  // The GPU may have been replaced.
  if (!getEncoders().includes(getSetting('obsRecEncoder'))) {
    setSetting('obsRecEncoder', getDefaultEncoder());
  }
  const encoder = getSetting('obsRecEncoder');
  noobs.SetVideoEncoder(encoder, encoderSettings(encoder, obsQuality));
};

// Video

const changeSource = (name: string, settings: ObsData) =>
  noobs.SetSourceSettings(name, {
    ...noobs.GetSourceSettings(name),
    ...settings,
  });

const listOptions = (source: string, property: string) => {
  const found = noobs
    .GetSourceProperties(source)
    .find((p) => p.name === property);
  if (!found?.items) throw new Error(`No ${property} list for ${source}`);
  return found.items;
};

const NO_CROP = { cropLeft: 0, cropRight: 0, cropTop: 0, cropBottom: 0 };

const ORIGIN = { x: 0, y: 0, scaleX: 1, scaleY: 1, ...NO_CROP };

let windowSearch: NodeJS.Timeout | undefined;

export const stopWindowSearch = () => clearTimeout(windowSearch);

/** The window may not exist yet when the game starts. */
export const attachToGame = (attemptsLeft = 10) => {
  const source = sources[SceneItem.GAME];
  if (!source || getSetting('obsCaptureMode') === 'monitor_capture') return;
  const window = listOptions(source, 'window').find((w) =>
    w.name.startsWith('[ffxiv_dx11.exe]: '),
  );
  if (window) {
    console.info('[Recorder] Found the game window', window);
    changeSource(source, { window: window.value });
  } else if (attemptsLeft > 0) {
    stopWindowSearch();
    windowSearch = setTimeout(() => attachToGame(attemptsLeft - 1), 5000);
  } else {
    console.warn('[Recorder] Could not find the game window');
  }
};

const captureOptions = (source: string): ObsData => {
  const { captureCursor, forceSdr, monitorIndex, obsCaptureMode } =
    getSettings();
  switch (obsCaptureMode) {
    case 'monitor_capture': {
      const monitors = listOptions(source, 'monitor_id').filter(
        (m) => m.value !== 'DUMMY',
      );
      const monitor = monitors[monitorIndex] ?? monitors[0];
      if (!monitor) throw new Error('No valid monitors');
      return {
        method: 0,
        monitor_id: monitor.value,
        force_sdr: forceSdr,
        capture_cursor: captureCursor,
      };
    }
    case 'game_capture':
      return {
        capture_mode: 'window',
        priority: 2,
        force_sdr: forceSdr,
        capture_cursor: captureCursor,
      };
    case 'window_capture':
      return {
        capture_mode: 'window',
        method: 2,
        compatibility: true,
        force_sdr: forceSdr,
        cursor: captureCursor,
      };
    default:
      throw new Error('Unrecognised capture mode');
  }
};

const captureName = (mode: string) => {
  if (mode === 'window_capture') return 'XIVRecorder Window Capture';
  if (mode === 'monitor_capture') return 'XIVRecorder Monitor Capture';
  return 'XIVRecorder Game Capture';
};

export const removeVideo = () => {
  stopWindowSearch();
  const source = sources[SceneItem.GAME];
  if (!source) return;
  noobs.RemoveSourceFromScene(source);
  noobs.DeleteSource(source);
  sources[SceneItem.GAME] = undefined;
};

export function configureVideo() {
  const { videoSourceXPosition, videoSourceYPosition, ...settings } =
    getSettings();
  removeVideo();
  const mode = settings.obsCaptureMode;
  const source = noobs.CreateSource(captureName(mode), mode);
  sources[SceneItem.GAME] = source;
  changeSource(source, captureOptions(source));
  noobs.AddSourceToScene(source);
  noobs.SetSourcePos(source, {
    ...NO_CROP,
    x: videoSourceXPosition,
    y: videoSourceYPosition,
    scaleX: settings.videoSourceScale,
    scaleY: settings.videoSourceScale,
  });
  if (isGameRunning()) attachToGame();
  // Added again to stay on top.
  void configureOverlay();
}

export const configureOverlay = async () => {
  const source = sources[SceneItem.OVERLAY];
  if (!source) return;
  noobs.RemoveSourceFromScene(source);
  const s = getSettings();
  if (!s.chatOverlayEnabled) return;
  const own = s.chatOverlayOwnImage && s.chatOverlayOwnImagePath;
  const file =
    own && (await exists(own))
      ? own
      : getAssetPath('poster', 'chat-overlay.png');
  changeSource(source, { file });
  noobs.AddSourceToScene(source);
  noobs.SetSourcePos(source, {
    x: s.chatOverlayXPosition,
    y: s.chatOverlayYPosition,
    scaleX: s.chatOverlayScale,
    scaleY: s.chatOverlayScale,
    cropLeft: s.chatOverlayCropX,
    cropRight: s.chatOverlayCropX,
    cropTop: s.chatOverlayCropY,
    cropBottom: s.chatOverlayCropY,
  });
};

/** From canvas to preview pixels. */
const previewScale = () => {
  const p = noobs.GetPreviewInfo();
  return Math.min(
    p.previewWidth / p.canvasWidth,
    p.previewHeight / p.canvasHeight,
  );
};

const NO_SOURCE: BoxDimensions = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  cropLeft: 0,
  cropRight: 0,
  cropTop: 0,
  cropBottom: 0,
};

/** In preview pixels. */
const getSourcePosition = (item: SceneItem): BoxDimensions => {
  const source = sources[item];
  if (!source) return NO_SOURCE;
  const scale = previewScale();
  const pos = noobs.GetSourcePos(source);
  const sx = scale * pos.scaleX;
  const sy = scale * pos.scaleY;
  return {
    x: pos.x * scale,
    y: pos.y * scale,
    width: pos.width * sx,
    height: pos.height * sy,
    cropLeft: pos.cropLeft * sx,
    cropRight: pos.cropRight * sx,
    cropTop: pos.cropTop * sy,
    cropBottom: pos.cropBottom * sy,
  };
};

const savePosition = (item: SceneItem, pos: SceneItemPosition) => {
  if (item === SceneItem.OVERLAY) {
    setSetting('chatOverlayXPosition', pos.x);
    setSetting('chatOverlayYPosition', pos.y);
    setSetting('chatOverlayScale', pos.scaleX);
    setSetting('chatOverlayCropX', pos.cropLeft);
    setSetting('chatOverlayCropY', pos.cropTop);
  } else {
    setSetting('videoSourceXPosition', pos.x);
    setSetting('videoSourceYPosition', pos.y);
    setSetting('videoSourceScale', pos.scaleX);
  }
};

const saveTimers: Partial<Record<SceneItem, NodeJS.Timeout>> = {};

/** In preview pixels. */
const setSourcePosition = (item: SceneItem, target: BoxDimensions) => {
  const source = sources[item];
  if (!source) return;
  const preview = previewScale();
  // One scale for both directions, to keep the aspect ratio.
  const scale = target.width / (noobs.GetSourcePos(source).width * preview);
  const pos = {
    x: target.x / preview,
    y: target.y / preview,
    scaleX: scale,
    scaleY: scale,
    cropLeft: target.cropLeft / (preview * scale),
    cropRight: target.cropRight / (preview * scale),
    cropTop: target.cropTop / (preview * scale),
    cropBottom: target.cropBottom / (preview * scale),
  };
  noobs.SetSourcePos(source, pos);
  clearTimeout(saveTimers[item]);
  saveTimers[item] = setTimeout(() => savePosition(item, pos), 1000);
};

/** The game is made to fit and centered. */
const fitToCanvas = (source: string): SceneItemPosition => {
  const { width, height } = noobs.GetSourcePos(source);
  const { canvasWidth, canvasHeight } = noobs.GetPreviewInfo();
  const scale = Math.min(canvasWidth / width, canvasHeight / height);
  return {
    ...NO_CROP,
    x: (canvasWidth - width * scale) / 2,
    y: (canvasHeight - height * scale) / 2,
    scaleX: scale,
    scaleY: scale,
  };
};

const resetSourcePosition = (item: SceneItem) => {
  const source = sources[item];
  if (!source) return;
  const pos = item === SceneItem.GAME ? fitToCanvas(source) : ORIGIN;
  noobs.SetSourcePos(source, pos);
  savePosition(item, pos);
  redrawPreview();
};

// Audio

const setMicMuted = (muted: boolean) => {
  if (state.mic === 'none' || (state.mic === 'muted') === muted) return;
  noobs.SetMuteAudioInputs(muted);
  setState({ mic: muted ? 'muted' : 'listening' });
};

let releaseTimer: NodeJS.Timeout | undefined;

const hasLiveMic = () =>
  audioSources.some((s) => s.type === AudioSourceType.INPUT && !s.muted);

/** Muted right away with push to talk, not on the first press. */
const resetMic = () => {
  clearTimeout(releaseTimer);
  if (!hasLiveMic()) {
    setState({ mic: 'none' });
    return;
  }
  const muted = getSetting('pushToTalk');
  noobs.SetMuteAudioInputs(muted);
  setState({ mic: muted ? 'muted' : 'listening' });
};

const onPress = (event: Parameters<typeof hotkeyMatches>[0]) => {
  if (!hotkeyMatches(event, 'pushToTalk')) return;
  clearTimeout(releaseTimer);
  setMicMuted(false);
};

/** Without modifiers, since they may have been released first. */
const onRelease = (event: Parameters<typeof hotkeyMatches>[0]) => {
  if (!hotkeyMatches(event, 'pushToTalk', false)) return;
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(
    () => setMicMuted(true),
    getSetting('pushToTalkReleaseDelay'),
  );
};

const listenForPushToTalk = (on: boolean) => {
  const change = on ? 'on' : 'off';
  uIOhook[change]('keydown', onPress);
  uIOhook[change]('mousedown', onPress);
  uIOhook[change]('keyup', onRelease);
  uIOhook[change]('mouseup', onRelease);
};

const setDevice = (name: string, src: AudioSource, device: string) =>
  changeSource(
    name,
    src.type === AudioSourceType.PROCESS
      ? // Matched by executable.
        { window: device, priority: 2 }
      : { device_id: device },
  );

/** Undefined if none was chosen. */
const findDevice = (name: string, src: AudioSource) => {
  if (src.type === AudioSourceType.PROCESS) return String(src.device ?? '');
  const devices = listOptions(name, 'device_id');
  // The id can change when a device is plugged in again.
  const found =
    devices.find((d) => d.value === src.device) ??
    devices.find((d) => d.name === src.friendly);
  if (!found) console.warn('[Recorder] Audio device not connected', src);
  // OBS keeps looking for it, e.g. for a virtual microphone that starts later.
  return found?.value ?? (src.device ? String(src.device) : undefined);
};

const addAudioSource = (src: AudioSource): AudioSource | undefined => {
  // OBS may choose another name.
  const id = noobs.CreateSource(src.id, src.type);
  const device = findDevice(id, src);
  if (device === undefined) {
    // Otherwise its name stays taken.
    noobs.DeleteSource(id);
    return undefined;
  }
  if (device) setDevice(id, src, device);
  noobs.SetSourceVolume(id, src.muted ? 0 : src.volume);
  noobs.SetSourceAudioTracks(id, src.tracks ?? defaultAudioTrack);
  noobs.AddSourceToScene(id);
  return { ...src, id, device };
};

const removeAudioSource = (id: string) => {
  noobs.RemoveSourceFromScene(id);
  noobs.DeleteSource(id);
  audioSources = audioSources.filter((s) => s.id !== id);
};

export const removeAudioSources = () => {
  listenForPushToTalk(false);
  clearTimeout(releaseTimer);
  for (const { id } of audioSources) removeAudioSource(id);
  setState({ mic: 'none' });
};

export const configureAudioFilters = () => {
  noobs.SetForceMono(getSetting('obsForceMono'));
  noobs.SetAudioSuppression(getSetting('obsAudioSuppression'));
};

export const configureAudio = () => {
  removeAudioSources();
  configureAudioFilters();
  const settings = getSettings();
  const saved = settings.audioSources.map((src) => {
    const added = addAudioSource(src);
    if (!added) return src;
    audioSources.push(added);
    return { ...src, device: added.device || src.device };
  });
  setSetting('audioSources', saved);

  if (settings.pushToTalk) listenForPushToTalk(true);
  resetMic();
};

/** The source is gone if the game was closed in the meantime. */
const tryChange = (id: string, settings: ObsData) => {
  try {
    changeSource(id, settings);
  } catch (error) {
    console.warn('[Recorder] Could not change audio source', id, error);
  }
};

export const recorderApi = {
  getEncoders,
  getDefaultEncoder,
  getPerformance,
  getDisplayInfo: () => noobs.GetPreviewInfo(),
  getSourcePosition,
  setSourcePosition,
  resetSourcePosition,
  configurePreview: (x: number, y: number, w: number, h: number) => {
    noobs.ConfigurePreview(x, y, w, h);
    redrawPreview();
  },
  showPreview: () => noobs.ShowPreview(),
  hidePreview: () => noobs.HidePreview(),
  disablePreview: () => noobs.DisablePreview(),

  /** For the volume bars in the settings, even if the game is closed. */
  audioSettingsOpen: () => {
    noobs.SetVolmeterEnabled(true);
    if (!isGameRunning()) configureAudio();
  },
  /** Windows can't sleep while audio devices are in use. */
  audioSettingsClosed: () => {
    noobs.SetVolmeterEnabled(false);
    if (!isGameRunning()) removeAudioSources();
  },
  /** Returns the name OBS gave it. */
  createAudioSource: (name: string, type: AudioSourceType) => {
    const id = noobs.CreateSource(name, type);
    noobs.SetSourceAudioTracks(id, defaultAudioTrack);
    noobs.AddSourceToScene(id);
    audioSources.push({ id, type, volume: 1, tracks: defaultAudioTrack });
    if (type === AudioSourceType.INPUT) resetMic();
    return id;
  },
  deleteAudioSource: (id: string) => {
    removeAudioSource(id);
    // Others may be in use, so leave them as they are.
    if (!hasLiveMic()) resetMic();
  },
  getAudioSourceProperties: (id: string) => noobs.GetSourceProperties(id),
  setAudioSourceDevice: (id: string, device: string) =>
    tryChange(id, { device_id: device }),
  /** Matched by executable. */
  setAudioSourceWindow: (id: string, window: string) =>
    tryChange(id, { window, priority: 2 }),
  setAudioSourceVolume: (id: string, volume: number) =>
    noobs.SetSourceVolume(id, volume),
  setAudioSourceTracks: (id: string, tracks: number) =>
    noobs.SetSourceAudioTracks(id, tracks),
};
