/** Folders: finding them on the first start, and checking them. */
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { getSetting, getSettings, setSetting } from '../config/settings';
import { t } from '../localisation/translations';
import { checkDisk, exists, takeOwnership } from './files';
import { ENCODERS } from './obsEnums';
import { getDefaultEncoder } from './recorder';
import { parseJson } from '../utils/trust';

/** When the newest log was written to, 0 if there's none. */
const lastLogged = (dir: string) => {
  try {
    const logs = fs
      .readdirSync(dir)
      .filter((f) => /^Network_.*\.log$/.test(f))
      .map((f) => fs.statSync(path.join(dir, f)).mtimeMs);
    return Math.max(0, ...logs);
  } catch {
    return 0;
  }
};

/** From IINACT's own settings. */
const configuredLogPath = (): string[] => {
  const file = path.join(
    app.getPath('appData'),
    'XIVLauncher/pluginConfigs/IINACT.json',
  );
  try {
    const { LogFilePath } = parseJson<{ LogFilePath?: string }>(
      fs.readFileSync(file, 'utf-8'),
    );
    return LogFilePath ? [LogFilePath] : [];
  } catch {
    return [];
  }
};

/** Documents may be redirected to OneDrive. The one in use comes first. */
const detectLogPath = () => {
  const home = app.getPath('home');
  const found = [
    ...configuredLogPath(),
    path.join(app.getPath('documents'), 'IINACT'),
    path.join(home, 'Documents', 'IINACT'),
    path.join(home, 'OneDrive', 'Documents', 'IINACT'),
    path.join(app.getPath('appData'), 'Advanced Combat Tracker/FFXIVLogs'),
  ].filter((dir) => fs.existsSync(dir));
  return found
    .map((dir) => ({ dir, time: lastLogged(dir) }))
    .sort((a, b) => b.time - a.time)[0]?.dir;
};

export const setDefaultLogPath = () => {
  if (!getSetting('iinactLogPath')) {
    setSetting('iinactLogPath', detectLogPath() ?? '');
  }
};

export const setDefaultStoragePath = () => {
  if (!getSetting('storagePath')) {
    const dir = path.join(app.getPath('videos'), 'XIV Recorder');
    fs.mkdirSync(dir, { recursive: true });
    setSetting('storagePath', dir);
  }
};

export const setDefaultEncoder = () => {
  if (getSetting('obsRecEncoder') === ENCODERS.OBS_X264) {
    setSetting('obsRecEncoder', getDefaultEncoder());
  }
};

/** Names used by older versions. */
const RENAMED_ENCODERS = new Map<string, string>([
  ['amd_amf_h264', ENCODERS.AMD_H264],
  ['jim_nvenc', ENCODERS.NVENC_H264],
  ['jim_av1_nvenc', ENCODERS.NVENC_AV1],
]);

export const migrateEncoder = () => {
  const renamed = RENAMED_ENCODERS.get(getSetting('obsRecEncoder'));
  if (renamed) setSetting('obsRecEncoder', renamed);
};

/** Where OBS records to. */
export const bufferPath = () => {
  const { bufferStoragePath, separateBufferPath, storagePath } = getSettings();
  return separateBufferPath
    ? bufferStoragePath
    : path.join(storagePath, '.temp');
};

const checkLogPath = async (dir: string) => {
  if (!dir) return;
  if (!(await exists(dir))) {
    throw new Error(
      `Log folder not found: ${dir}. Make sure ACT or IINACT is installed and the log path is correct.`,
    );
  }
  if (lastLogged(dir)) return;
  const detected = detectLogPath();
  if (detected && detected !== dir && lastLogged(detected)) {
    throw new Error(
      `No logs found in ${dir}, but there are some in ${detected}. Update the log path setting.`,
    );
  }
};

/** Throws with a message for the user. */
export const checkFolders = async () => {
  const { iinactLogPath, maxStorage, storagePath } = getSettings();
  const buffer = bufferPath();
  // The player cuts paths off at a #.
  if (storagePath.includes('#') || !(await exists(storagePath))) {
    throw new Error(t('ErrorStoragePathInvalid'));
  }
  await checkDisk(storagePath, maxStorage);
  if (!buffer || !(await exists(path.dirname(buffer)))) {
    throw new Error(t('ErrorBufferPathInvalid'));
  }
  if (path.resolve(storagePath) === path.resolve(buffer)) {
    throw new Error(t('ErrorStoragePathSameAsBufferPath'));
  }
  const bufferExists = await exists(buffer);
  await checkDisk(bufferExists ? buffer : path.dirname(buffer), 10);
  await takeOwnership(storagePath, 'storage');
  if (bufferExists) await takeOwnership(buffer, 'buffer');
  await checkLogPath(iinactLogPath);
};
