/**
 * Reads a time window from the IINACT logs. Files can be hundreds of MB, so the
 * start is found by binary search.
 */
import fs from 'fs';
import path from 'path';
import { StringDecoder } from 'string_decoder';

export type LogFile = { file: string; start: number; end: number };

const LOG_NAME = /^Network_\d+_\d{8}\.log$/;

/** "2026-12-12T01:31:53.3800000-05:00" -> epoch ms */
export const parseTs = (s: string | undefined): number => {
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

const fileIndex = new Map<string, LogFile & { key: string }>();

/** Oldest first. */
export const listLogFiles = async (dir: string): Promise<LogFile[]> => {
  const names = (await fs.promises.readdir(dir)).filter((n) =>
    LOG_NAME.test(n),
  );
  const out: LogFile[] = [];
  for (const name of names) {
    const file = path.join(dir, name);
    try {
      // eslint-disable-next-line no-await-in-loop
      const st = await fs.promises.stat(file);
      const key = `${st.size}:${st.mtimeMs}`;
      const known = fileIndex.get(file);
      if (known && known.key === key) {
        out.push(known);
        continue;
      }
      // eslint-disable-next-line no-await-in-loop
      const fh = await fs.promises.open(file, 'r');
      try {
        // eslint-disable-next-line no-await-in-loop
        const { buf, n } = await readAt(fh, 512, 0);
        const start = firstTs(buf.subarray(0, n), false);
        if (Number.isNaN(start)) continue;
        const entry = { file, start, end: st.mtimeMs, key };
        fileIndex.set(file, entry);
        out.push(entry);
      } finally {
        // eslint-disable-next-line no-await-in-loop
        await fh.close();
      }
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
    // eslint-disable-next-line no-await-in-loop
    const { buf, n } = await readAt(fh, 4096, mid);
    const ts = firstTs(buf.subarray(0, n), true);
    if (Number.isNaN(ts) || ts < target) lo = mid;
    else hi = mid;
  }
  return lo;
};

/** Calls back for each line of the given types in [from, to], split on '|'. */
export const scanLog = async (
  file: string,
  from: number,
  to: number,
  types: Set<string>,
  onLine: (f: string[], t: number) => void,
) => {
  const fh = await fs.promises.open(file, 'r');
  try {
    const { size } = await fh.stat();
    let pos = await seek(fh, size, from);
    let carry = '';
    let first = pos > 0;
    const decoder = new StringDecoder('utf8');
    while (pos < size) {
      // eslint-disable-next-line no-await-in-loop
      const { buf, n } = await readAt(fh, 1024 * 1024, pos);
      if (n <= 0) break;
      pos += n;
      const lines = (carry + decoder.write(buf.subarray(0, n))).split('\n');
      carry = lines.pop() ?? '';
      if (first) {
        lines.shift(); // partial line
        first = false;
      }
      for (const line of lines) {
        if (!types.has(line.slice(0, line.indexOf('|')))) continue;
        const f = line.split('|');
        const t = parseTs(f[1]);
        if (Number.isNaN(t) || t < from) continue;
        if (t > to) return;
        onLine(f, t);
      }
    }
  } finally {
    await fh.close();
  }
};
