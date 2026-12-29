/**
 * Overrides the console methods to also write to a file in the main process.
 * Files are dated and rotated at 1MB, up to 500 of them.
 */
import path from 'path';
import log from 'electron-log/main';
import fs from 'fs';

/** Duplicated from util to avoid an import cycle. */
const fixPathWhenPackaged = (p: string) =>
  p.replace('app.asar', 'app.asar.unpacked');

/** YYYY-MM-DD in local time. */
const getLocalDate = () => {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
};

const logPrefix = 'XIVRecorder';
let logIndex = 0;
let logDate = getLocalDate();
const maxTotalLogFiles = 500;
let dateChangedTimeout: NodeJS.Timeout | undefined = undefined;

/**
 * One more than the highest existing index, so every launch starts a new file.
 */
const getNextLogIndex = () => {
  const dir = getApplicationLogDir();
  logDate = getLocalDate();

  try {
    // Only runs on startup, so sync is fine.
    const files = fs.readdirSync(dir);
    const prefix = `${logPrefix}-${logDate}.`;

    const indices = files
      .filter((file) => file.startsWith(prefix) && file.endsWith('.log'))
      .map((file) => Number(file.slice(prefix.length, -'.log'.length)))
      .filter(Number.isInteger);

    logIndex = indices.length > 0 ? Math.max(...indices) + 1 : 0;
    console.info('[Logging] Application log index is', logIndex);
  } catch {
    // Too early to end up in the log file, but shows in a terminal.
    console.error('[Logging] Failed to read application log directory', dir);
  }
};

const getApplicationLogPath = () => {
  const dir = getApplicationLogDir();
  const date = getLocalDate();

  if (date !== logDate) {
    logIndex = 0;
    logDate = date;
    clearTimeout(dateChangedTimeout);
    dateChangedTimeout = setTimeout(onDateChanged, 0);
  }

  const padded = String(logIndex).padStart(3, '0');
  const fileName = `${logPrefix}-${date}.${padded}.log`;
  return path.join(dir, fileName);
};

const onDateChanged = () => {
  console.info('[Logging] Date changed, resetting log index.');
  void removeExcessLogs();
};

export const setupApplicationLogging = (): string => {
  getNextLogIndex();
  log.transports.file.resolvePathFn = getApplicationLogPath;

  log.transports.file.archiveLogFn = () => {
    logIndex++;
  };

  log.transports.file.maxSize = 1024 * 1024; // 1MB
  Object.assign(console, log.functions);
  void removeExcessLogs();
  return getApplicationLogDir();
};

export const getApplicationLogDir = () => {
  const parent = fixPathWhenPackaged(__dirname);
  const dir = 'logs';
  return path.join(parent, dir);
};

const removeExcessLogs = async () => {
  console.info('[Logging] Removing excess application logs');

  try {
    const dir = getApplicationLogDir();
    const files = await fs.promises.readdir(dir);

    const appLogs = files
      .filter((file) => file.startsWith(logPrefix) && file.endsWith('.log'))
      .map((file) => path.join(dir, file));

    const appLogStats = await Promise.all(
      appLogs.map(async (file) => {
        const stats = await fs.promises.stat(file);
        return { file, stats };
      }),
    );

    const excessLogs = appLogStats
      .sort((a, b) => b.stats.birthtimeMs - a.stats.birthtimeMs)
      .slice(maxTotalLogFiles);

    if (excessLogs.length > 0) {
      console.info(
        '[Logging] Removing',
        excessLogs.length,
        'excess application logs',
      );

      await Promise.all(excessLogs.map((log) => fs.promises.unlink(log.file)));
    }
  } catch (err) {
    console.error('[Logging] Failed to remove excess logs', err);
  }
};
