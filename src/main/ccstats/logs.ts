/**
 * Finds what happened in the arenas in the network logs of ACT and IINACT, and
 * follows the newest one.
 */
import fs from 'fs';
import path from 'path';
import { arenaOf } from 'pvp-log/data';
import { sleep } from '../../utils/async';

/** From entering an arena until the next place. */
export type Visit = {
  from: number;
  to: number;
  /** The time in the log. */
  entered: string;
  /** The line that says who is playing. */
  player: string;
};

export type Visits = {
  visits: Visit[];
  /** Where to go on reading. The start of a visit if it isn't over. */
  rest: number;
  player: string;
};

type Batch = {
  /** The log it's from. Null if there's no log yet. */
  file: string | null;
  text: string;
};

const CHUNK = 4 << 20;
const BATCH = 1 << 20;
const NEW_LINES_MS = 1000;
const NEWLINE = '\n'.charCodeAt(0);

/**
 * Network_<version>_<date>.log by date, then name. An update of the plugin
 * starts a second log on the same day.
 */
const orderOf = (name: string) => {
  const date = /^Network_(?:.*_)?([^_]*)\.log$/.exec(name)?.[1];
  return date === undefined ? undefined : `${date} ${name}`;
};

/** Oldest first. Empty if there's no such folder. */
export const listLogs = async (folder: string) => {
  const names = await fs.promises.readdir(folder).catch(() => []);
  return names
    .flatMap((name) => {
      const order = orderOf(name);
      return order === undefined ? [] : [{ name, order }];
    })
    .sort((a, b) => (a.order < b.order ? -1 : 1))
    .map(({ name }) => name);
};

/** Only names from `listLogs`, so nothing else can be read. */
const pathOf = (folder: string, name: string) => {
  if (orderOf(name) === undefined || /[/\\:]/.test(name)) {
    throw new Error(`Not a log: ${name}`);
  }
  return path.join(folder, name);
};

/** Undefined if the line isn't about an arena. */
const arenaAt = (line: string) => {
  const territory = parseInt(line.split('|')[2] ?? '', 16);
  return arenaOf(territory) && territory;
};

/** Calls back with whole lines, each part starting at a new line. */
const readParts = async (
  file: string,
  onPart: (part: Buffer, at: number) => void,
) => {
  const handle = await fs.promises.open(file);
  try {
    let at = 0;
    let left: Buffer = Buffer.alloc(0);
    for (;;) {
      const chunk = Buffer.allocUnsafe(CHUNK);
      const { bytesRead } = await handle.read(chunk, 0, CHUNK, null);
      if (!bytesRead) return at;
      const data = Buffer.concat([left, chunk.subarray(0, bytesRead)]);
      const end = data.lastIndexOf(NEWLINE) + 1;
      if (end) onPart(data.subarray(0, end), at);
      at += end;
      left = data.subarray(end);
    }
  } finally {
    await handle.close();
  }
};

/** Where the lines of a kind start, like "01|". */
const startsOf = (part: Buffer, kind: string) => {
  const found = part.subarray(0, kind.length).toString() === kind ? [0] : [];
  const search = `\n${kind}`;
  for (let at = part.indexOf(search); at >= 0; ) {
    found.push(at + 1);
    at = part.indexOf(search, at + 1);
  }
  return found;
};

export const findVisits = async (
  folder: string,
  name: string,
): Promise<Visits> => {
  const visits: Visit[] = [];
  let open: { visit: Visit; territory: number } | undefined;
  let player = '';

  const zoned = (line: string, from: number, to: number) => {
    const territory = arenaAt(line);
    // The same arena again is the same match, after a disconnect.
    if (open && territory === open.territory) return;
    // With this line, as it ends the match.
    if (open) visits.push({ ...open.visit, to });
    const entered = line.split('|')[1] ?? '';
    open = territory
      ? { visit: { from, to, entered, player }, territory }
      : undefined;
  };

  const end = await readParts(pathOf(folder, name), (part, at) => {
    const starts = [...startsOf(part, '01|'), ...startsOf(part, '02|')];
    for (const start of starts.sort((a, b) => a - b)) {
      const stop = part.indexOf(NEWLINE, start) + 1;
      const line = part.toString('utf-8', start, stop);
      if (line.startsWith('02|')) player = line;
      else zoned(line, at + start, at + stop);
    }
  });
  return { visits, rest: open?.visit.from ?? end, player };
};

export const readVisit = async (
  folder: string,
  name: string,
  from: number,
  to: number,
): Promise<Uint8Array> => {
  const handle = await fs.promises.open(pathOf(folder, name));
  try {
    const text = new Uint8Array(Math.max(0, to - from));
    const { bytesRead } = await handle.read(text, 0, text.length, from);
    return text.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
};

/** Goes on in the log `name`, and then the ones after it. */
class LogFollower {
  /** The last line, if it isn't fully written yet. */
  private partial: Buffer = Buffer.alloc(0);

  private inArena = false;

  constructor(
    private folder: string,
    private name: string,
    private at: number,
  ) {
    if (name) pathOf(folder, name);
  }

  /** Empty if nothing was written since the last time. */
  async read(): Promise<Batch> {
    const batch = await this.readOpen();
    if (batch.text || !(await this.openNext())) return batch;
    return this.readOpen();
  }

  private async openNext() {
    const current = orderOf(this.name) ?? '';
    const next = (await listLogs(this.folder)).find(
      (name) => (orderOf(name) ?? '') > current,
    );
    if (next === undefined) return false;
    Object.assign(this, { name: next, at: 0, inArena: false });
    this.partial = Buffer.alloc(0);
    return true;
  }

  private async readOpen(): Promise<Batch> {
    if (!this.name) return { file: null, text: '' };
    const handle = await fs.promises.open(pathOf(this.folder, this.name));
    try {
      let text = '';
      while (text.length < BATCH) {
        const chunk = Buffer.allocUnsafe(BATCH);
        const { bytesRead } = await handle.read(chunk, 0, BATCH, this.at);
        if (!bytesRead) break;
        this.at += bytesRead;
        text += this.wanted(chunk.subarray(0, bytesRead));
      }
      return { file: this.name, text };
    } finally {
      await handle.close();
    }
  }

  /** Everything from the arenas, and the places and players in between. */
  private wanted(chunk: Buffer) {
    const data = Buffer.concat([this.partial, chunk]);
    const end = data.lastIndexOf(NEWLINE) + 1;
    this.partial = data.subarray(end);
    const lines = data.toString('utf-8', 0, end).split(/(?<=\n)/);
    const isWanted = (line: string) => {
      if (line.startsWith('01|')) {
        this.inArena = arenaAt(line) !== undefined;
        return true;
      }
      return this.inArena || line.startsWith('02|');
    };
    return lines.filter(isWanted).join('');
  }
}

let follower: LogFollower | undefined;

export const openLogs = (folder: string, name: string, at: number) => {
  follower = new LogFollower(folder, name, at);
};

/** Waits a second if there's nothing new. */
export const readLogs = async (): Promise<Batch> => {
  const current = follower;
  if (!current) return { file: null, text: '' };
  const batch = await current.read();
  if (batch.text) return batch;
  await sleep(NEW_LINES_MS);
  return current.read();
};
