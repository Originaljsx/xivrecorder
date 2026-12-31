/** Reads new lines from the newest IINACT log. */
import fs from 'fs';
import path from 'path';

const POLL_MS = 1000;
const TIMEOUT_MS = 30 * 60_000;

/** The names sort by date. */
const newestLog = async (dir: string) => {
  const files = await fs.promises.readdir(dir);
  return files
    .filter((f) => /^Network_.*\.log$/.test(f))
    .sort()
    .at(-1);
};

const sizeOf = async (dir: string, file: string | undefined) =>
  file ? (await fs.promises.stat(path.join(dir, file))).size : 0;

/** Up to the last complete line, since IINACT may be in the middle of one. */
const readFrom = async (file: string, position: number) => {
  const stream = fs.createReadStream(file, { start: position });
  const data = Buffer.concat(await stream.toArray());
  return data.subarray(0, data.lastIndexOf('\n') + 1);
};

/** `onQuiet` is called after half an hour without lines. */
export const readLog = async (
  dir: string,
  onLine: (line: string) => void,
  onQuiet: () => void,
) => {
  let file = await newestLog(dir).catch(() => undefined);
  // Only new lines are read.
  let position = await sizeOf(dir, file);
  let quiet: NodeJS.Timeout | undefined;
  let busy = false;
  let stopped = false;
  console.info('[LogReader] Reading', dir, file);

  const readLines = async () => {
    if (!file || (await sizeOf(dir, file)) <= position) return;
    const data = await readFrom(path.join(dir, file), position);
    if (stopped || data.length === 0) return;
    position += data.length;
    clearTimeout(quiet);
    quiet = setTimeout(onQuiet, TIMEOUT_MS);
    for (const line of data.toString('utf-8').split('\n')) {
      if (line.trim()) onLine(line.trim());
    }
  };

  const poll = async () => {
    if (busy) return;
    busy = true;
    try {
      await readLines();
      const newest = await newestLog(dir);
      // A new file starts at midnight.
      if (newest !== file) {
        console.info('[LogReader] New log', newest);
        file = newest;
        position = 0;
        await readLines();
      }
    } catch (error) {
      console.warn('[LogReader] Could not read the log', String(error));
    }
    busy = false;
  };

  // Faster than polling, but doesn't work everywhere, e.g. not on OneDrive.
  let watcher: fs.FSWatcher | undefined;
  try {
    watcher = fs.watch(dir, poll).on('error', () => {});
  } catch (error) {
    console.warn('[LogReader] Only polling', String(error));
  }
  const timer = setInterval(poll, POLL_MS);

  return () => {
    stopped = true;
    watcher?.close();
    clearInterval(timer);
    clearTimeout(quiet);
  };
};
