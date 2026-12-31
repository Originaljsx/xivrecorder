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

const hasNetworkLogs = (dir: string) => {
  try {
    return fs.readdirSync(dir).some((f) => /^Network_.*\.log$/.test(f));
  } catch {
    return false;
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

/** Documents may be redirected to OneDrive. Folders with logs come first. */
const detectLogPath = () => {
  const home = app.getPath('home');
  const found = [
    ...configuredLogPath(),
    path.join(app.getPath('documents'), 'IINACT'),
    path.join(home, 'Documents', 'IINACT'),
    path.join(home, 'OneDrive', 'Documents', 'IINACT'),
  ].filter((dir) => fs.existsSync(dir));
  return found.find(hasNetworkLogs) ?? found[0];
};

export const setDefaultPaths = () => {
  if (!getSetting('iinactLogPath')) {
    setSetting('iinactLogPath', detectLogPath() ?? '');
  }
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
      `IINACT log directory not found: ${dir}. Make sure IINACT is installed and the log path is correct.`,
    );
  }
  if (hasNetworkLogs(dir)) return;
  const detected = detectLogPath();
  if (detected && detected !== dir && hasNetworkLogs(detected)) {
    throw new Error(
      `No IINACT logs found in ${dir}, but IINACT appears to be writing to ${detected}. Update the IINACT Log Path setting.`,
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
