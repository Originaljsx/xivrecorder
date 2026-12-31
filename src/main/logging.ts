/** Writes the console to dated files, rotated at 1 MB, up to 500 of them. */
import fs from 'fs';
import path from 'path';
import log from 'electron-log/main';
import { unpacked } from './paths';

const MAX_FILES = 500;

export const logDir = path.join(unpacked(__dirname), 'logs');

/** YYYY-MM-DD in local time. */
const today = () => new Date().toLocaleDateString('sv-SE');

const listLogs = () =>
  fs.existsSync(logDir)
    ? fs.readdirSync(logDir).filter((f) => /^XIVRecorder.*\.log$/.test(f))
    : [];

const removeOldLogs = () => {
  const files = listLogs()
    .map((f) => path.join(logDir, f))
    .map((file) => ({ file, time: fs.statSync(file).birthtimeMs }))
    .sort((a, b) => b.time - a.time);
  for (const { file } of files.slice(MAX_FILES)) fs.rmSync(file);
};

/** One after the last, so each launch starts a new file. */
const nextIndex = (date: string) =>
  Math.max(
    -1,
    ...listLogs()
      .filter((f) => f.startsWith(`XIVRecorder-${date}.`))
      .map((f) => Number(f.split('.')[1]) || 0),
  ) + 1;

export const setupLogging = () => {
  let date = today();
  let index = nextIndex(date);
  log.transports.file.resolvePathFn = () => {
    if (date !== today()) {
      date = today();
      index = 0;
    }
    const number = String(index).padStart(3, '0');
    return path.join(logDir, `XIVRecorder-${date}.${number}.log`);
  };
  log.transports.file.archiveLogFn = () => {
    index++;
  };
  log.transports.file.maxSize = 1024 * 1024;
  Object.assign(console, log.functions);
  try {
    removeOldLogs();
  } catch (error) {
    console.warn('[Logging] Could not remove old logs', error);
  }
};
