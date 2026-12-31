import 'source-map-support/register';
import electronDebug from 'electron-debug';
import os from 'os';
import path from 'path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  protocol,
  screen,
  shell,
  Tray,
} from 'electron';
import { uIOhook } from 'uiohook-napi';
import {
  getSetting,
  getSettings,
  setSetting,
  type Settings,
} from '../config/settings';
import { setLanguage, t } from '../localisation/translations';
import { VideoCategory } from '../types/VideoCategory';
import { getLogStats } from './CCLogDeaths';
import { getReplay } from './CCReplay';
import { getWaveform } from './ClipWaveform';
import { projectUrl } from './constants';
import { openInExplorer, readMetadata } from './files';
import { stopGameWatch } from './game';
import { getNextKeyPress, hotkeyMatches, isChoosingHotkey } from './hotkeys';
import { logDir, setupLogging } from './logging';
import { getArenaModel, getReplayModel } from './models';
import { getAssetPath } from './paths';
import { pvpStatsApi } from './pvpStats';
import { changeSetting, startup } from './reconfigure';
import { initObs, recorderApi, shutdownObs, stop } from './recorder';
import { forceEndActivity, toggleManualRecording } from './recording';
import { setDefaultEncoder, setDefaultPaths } from './setup';
import { refreshStatus, state } from './status';
import { installUpdate, watchForUpdates } from './updates';
import { queueVideo } from './videoQueue';
import { refreshVideos, videosApi } from './videos';
import { handleVodRequest, vodScheme } from './vod';
import { getWindow, send, setWindow } from './window';
import { trust } from '../utils/trust';

setupLogging();
const version = `XIV Recorder v${app.getVersion()}`;
console.info('[Main] Starting', version, os.platform(), os.release());

const debug =
  process.env.NODE_ENV === 'development' || process.env.DEBUG_PROD === 'true';
if (debug) electronDebug();

setLanguage(getSetting('language'));
const firstTimeSetup = getSetting('firstTimeSetup');
if (firstTimeSetup) setDefaultPaths();

/** It breaks the display on some PCs. Can only be turned off at the start. */
const hardwareAcceleration = getSetting('hardwareAcceleration');
if (!hardwareAcceleration) app.disableHardwareAcceleration();

protocol.registerSchemesAsPrivileged([vodScheme]);

const hide = () => {
  send('pausePlayer');
  getWindow()?.hide();
};

/** Empty if nothing was chosen. */
const choosePath = async (options: Electron.OpenDialogOptions) => {
  const window = getWindow();
  if (!window) return '';
  const { filePaths } = await dialog.showOpenDialog(window, options);
  return filePaths[0] ?? '';
};

const POSITIONS = ['Left', 'Middle', 'Right'];

/** From left to right. The index is OBS' one. */
const getDisplays = () => {
  const primary = screen.getPrimaryDisplay().id;
  const all = screen.getAllDisplays();
  return all
    .map(({ id, bounds, size, scaleFactor }, index) => ({
      index,
      primary: id === primary,
      x: bounds.x,
      width: Math.floor(size.width * scaleFactor),
      height: Math.floor(size.height * scaleFactor),
    }))
    .sort((a, b) => a.x - b.x)
    .map((display, i) => {
      const last = i === all.length - 1 && i > 0;
      const position = POSITIONS[last ? 2 : Math.min(i, 1)];
      return {
        ...display,
        position: position === 'Middle' ? `Middle #${i}` : position,
      };
    });
};

const createClip = async (source: string, offset: number, duration: number) => {
  const now = new Date();
  const metadata = await readMetadata(source);
  const date = now.toLocaleString('sv-SE').replaceAll(':', '-');
  await queueVideo({
    source,
    suffix: `Clipped at ${date}`,
    offset: Math.max(0, offset),
    duration,
    clip: true,
    metadata: {
      ...metadata,
      duration,
      parentCategory: metadata.category,
      category: VideoCategory.Clips,
      protected: true,
      clippedAt: now.getTime(),
    },
  });
};

/** What the window can call, see renderer/ipc.ts. */
const api = {
  ...recorderApi,
  ...videosApi,
  ...pvpStatsApi,
  getArenaModel,
  getReplayModel,
  getLogStats,
  getReplay,
  getWaveform,
  getNextKeyPress,
  getDisplays,
  createClip,
  toggleManualRecording,
  installUpdate,
  getVersion: () => version,
  getHardwareAcceleration: () => hardwareAcceleration,
  forceStopRecording: async () => {
    if (state.activity) await forceEndActivity();
    else await stop().catch(() => {});
  },
  setSettings: (changes: Partial<Settings>) => {
    for (const key of trust<(keyof Settings)[]>(Object.keys(changes))) {
      changeSetting(key, trust(changes[key]));
    }
  },
  chooseFolder: () => choosePath({ properties: ['openDirectory'] }),
  chooseImage: () =>
    choosePath({
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['gif', 'png'] }],
    }),
  openLogs: () => openInExplorer(logDir),
  openProjectPage: () => shell.openExternal(projectUrl),
  minimize: () => {
    if (getSetting('minimizeToTray')) hide();
    else getWindow()?.minimize();
  },
  toggleMaximize: () => {
    const window = getWindow();
    if (window?.isMaximized()) window.unmaximize();
    else window?.maximize();
  },
  quit: () => {
    if (getSetting('minimizeOnQuit')) hide();
    else getWindow()?.close();
  },
};

export type Api = typeof api;

for (const [name, handler] of Object.entries(api)) {
  ipcMain.handle(name, (_event, ...args: unknown[]) =>
    trust<(...a: unknown[]) => unknown>(handler)(...args),
  );
}
ipcMain.on('getSettings', (event) => {
  event.returnValue = getSettings();
});

let tray: Tray | undefined;

const createTray = () => {
  const show = () => getWindow()?.show();
  tray = new Tray(getAssetPath('icon/small-icon.png'));
  tray.setToolTip('XIV Recorder');
  tray.on('double-click', show);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: t('SystemTrayOpen'), click: show },
      { label: t('SystemTrayQuit'), click: () => getWindow()?.close() },
    ]),
  );
};

/** Hidden, for the shortcuts. */
const createMenu = () =>
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'View',
        visible: false,
        submenu: [
          { role: 'reload', accelerator: 'CommandOrControl+R' },
          { role: 'toggleDevTools', accelerator: 'CommandOrControl+Shift+I' },
          { role: 'zoomIn', accelerator: 'CommandOrControl+Plus' },
          { role: 'zoomIn', accelerator: 'CommandOrControl+=' },
          { role: 'zoomOut', accelerator: 'CommandOrControl+-' },
          { role: 'resetZoom', accelerator: 'CommandOrControl+0' },
        ],
      },
    ]),
  );

/** Windows repeats keydown while a key is held. */
let heldKey: number | undefined;

const listenForHotkey = () => {
  uIOhook.on('keydown', (event) => {
    if (isChoosingHotkey() || event.keycode === heldKey) return;
    if (!hotkeyMatches(event, 'manualRecord')) return;
    heldKey = event.keycode;
    void toggleManualRecording();
  });
  uIOhook.on('keyup', (event) => {
    if (event.keycode === heldKey) heldKey = undefined;
  });
  uIOhook.start();
};

const createWindow = async () => {
  const window = new BrowserWindow({
    show: false,
    height: 1020 * 0.9,
    width: 1980 * 0.8,
    icon: getAssetPath('icon/small-icon.png'),
    frame: false,
    title: version,
    webPreferences: {
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });
  setWindow(window);
  initObs();
  await startup();
  if (firstTimeSetup) {
    setDefaultEncoder();
    setSetting('firstTimeSetup', false);
  }

  // Also after a reload with Ctrl+R.
  window.on('ready-to-show', () => {
    if (!getSetting('startMinimized')) window.show();
    refreshStatus();
    void refreshVideos();
  });
  window.on('focus', () => send('focus', true));
  window.on('blur', () => send('focus', false));
  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });
  const url =
    process.env.NODE_ENV === 'development'
      ? 'http://localhost:1212/index.html'
      : `file://${path.resolve(__dirname, '../renderer/index.html')}`;
  await window.loadURL(url);

  createTray();
  listenForHotkey();
  watchForUpdates();
};

app.on('window-all-closed', () => app.quit());

app.on('before-quit', () => {
  tray?.destroy();
  stopGameWatch();
  uIOhook.stop();
  shutdownObs();
});

app.on('second-instance', () => {
  const window = getWindow();
  if (window?.isMinimized()) window.restore();
  window?.show();
  window?.focus();
});

const start = async () => {
  await app.whenReady();
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  createMenu();
  protocol.handle('vod', handleVodRequest);
  await createWindow();
};

start().catch(console.error);
