/**
 * Reads a time window from the IINACT logs. Files can be hundreds of MB, so the
 * start is found by binary search.
 */
import { splitLine, type LogLine } from 'parsing/logLine';
import fs from 'fs';
import path from 'path';
import { StringDecoder } from 'string_decoder';
import { getSetting } from '../config/settings';

type LogFile = { file: string; start: number; end: number };

const LOG_NAME = /^Network_\d+_\d{8}\.log$/;

/** "2026-12-12T01:31:53.3800000-05:00" -> epoch ms */
const parseTs = (s: string | undefined): number => {
  if (!s || s.length < 27) return NaN;
  // Date.parse only takes milliseconds, so cut the 7-digit fraction.
  return Date.parse(s.slice(0, 23) + s.slice(27));
};

/** First complete line in `buf`. */
const firstTs = (buf: Buffer, skipPartial: boolean): number => {
  let i = 0;
  if (skipPartial) {
    i = buf.indexOf(10) + 1;
    if (i <= 0) return NaN;
  }
  const a = buf.indexOf(124, i); // '|'
  if (a < 0) return NaN;
  return parseTs(buf.toString('latin1', a + 1, a + 34));
};

const readAt = async (
  fh: fs.promises.FileHandle,
  length: number,
  position: number,
) => {
  const arr = new Uint8Array(length);
  const { bytesRead } = await fh.read(arr, 0, length, position);
  return { buf: Buffer.from(arr.buffer, 0, bytesRead), n: bytesRead };
};

/** NaN if it has no lines. */
const startOf = async (file: string) => {
  const fh = await fs.promises.open(file, 'r');
  try {
    const { buf, n } = await readAt(fh, 512, 0);
    return firstTs(buf.subarray(0, n), false);
  } finally {
    await fh.close();
  }
};

const fileIndex = new Map<string, LogFile & { key: string }>();

/** Oldest first. */
const listLogFiles = async (dir: string): Promise<LogFile[]> => {
  const names = (await fs.promises.readdir(dir)).filter((n) =>
    LOG_NAME.test(n),
  );
  const out: LogFile[] = [];
  for (const name of names) {
    const file = path.join(dir, name);
    try {
      const st = await fs.promises.stat(file);
      const key = `${st.size}:${st.mtimeMs}`;
      const known = fileIndex.get(file);
      const start = known?.key === key ? known.start : await startOf(file);
      if (Number.isNaN(start)) continue;
      const entry = { file, start, end: st.mtimeMs, key };
      fileIndex.set(file, entry);
      out.push(entry);
    } catch {
      /* unreadable file, skip */
    }
  }
  return out.sort((a, b) => a.start - b.start);
};

/** At or shortly before the first line at `target`. */
const seek = async (
  fh: fs.promises.FileHandle,
  size: number,
  target: number,
): Promise<number> => {
  let lo = 0;
  let hi = size;
  while (hi - lo > 256 * 1024) {
    const mid = Math.floor((lo + hi) / 2);
    const { buf, n } = await readAt(fh, 4096, mid);
    const ts = firstTs(buf.subarray(0, n), true);
    if (Number.isNaN(ts) || ts < target) lo = mid;
    else hi = mid;
  }
  return lo;
};

/** The lines from shortly before `from` to the end of the file. */
async function* linesFrom(file: string, from: number) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const { size } = await fh.stat();
    let pos = await seek(fh, size, from);
    let carry = '';
    let first = pos > 0;
    const decoder = new StringDecoder('utf8');
    while (pos < size) {
      const { buf, n } = await readAt(fh, 1024 * 1024, pos);
      if (n <= 0) break;
      pos += n;
      const lines = (carry + decoder.write(buf.subarray(0, n))).split('\n');
      carry = lines.pop() ?? '';
      if (first) {
        lines.shift(); // partial line
        first = false;
      }
      yield lines;
    }
  } finally {
    await fh.close();
  }
}

const scanLog = async (
  file: string,
  from: number,
  to: number,
  types: ReadonlySet<string>,
  onLine: (f: LogLine, t: number) => void,
) => {
  for await (const lines of linesFrom(file, from)) {
    for (const line of lines) {
      if (!types.has(line.slice(0, line.indexOf('|')))) continue;
      const f = splitLine(line);
      const t = parseTs(f[1]);
      if (t > to) return;
      if (t >= from) onLine(f, t);
    }
  }
};

/** Undefined if the folder isn't set or doesn't exist. */
export const logDir = () => {
  const dir = getSetting('iinactLogPath');
  return dir && fs.existsSync(dir) ? dir : undefined;
};

/**
 * Calls back for each line of the given types in [from, to], split on '|'.
 * False if no log covers the time.
 */
export const readLogs = async (
  dir: string,
  from: number,
  to: number,
  types: ReadonlySet<string>,
  onLine: (f: LogLine, t: number) => void,
) => {
  const files = (await listLogFiles(dir)).filter(
    (f) => f.start <= to && f.end >= from,
  );
  for (const { file } of files) await scanLog(file, from, to, types, onLine);
  return files.length > 0;
};

/** IINACT may still be writing newer matches to the log. */
export const isSettled = (end: number) => Date.now() - end > 2 * 60_000;
