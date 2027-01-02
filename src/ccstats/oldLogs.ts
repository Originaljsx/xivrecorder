/** Reads the matches that are already in the logs, several at once. */
import { timeOf } from 'pvp-log';
import { useSyncExternalStore } from 'react';
import type { Visit } from 'main/ccstats/logs';
import { api, type ReadMatch } from './api';
import { READER_VERSION, type Seen } from './data/build';
import { trust } from './trust';

/** Leaves something for the game. */
const ALL = Math.min(Math.max(navigator.hardwareConcurrency - 1, 2), 16);
/**
 * The page is drawn again with each save. Matches that are already in the list
 * are read again in the background, so that nothing lags.
 */
const FIRST_TIME = { workers: ALL, saveEveryMs: 400 };
const AGAIN = { workers: Math.min(ALL, 3), saveEveryMs: 3000 };
/** Since the app was closed. */
const LAST_LOG = { workers: 1, saveEveryMs: 400 };
const SEARCHES = 3;
const SAVE_CHECK_MS = 50;

/** How many matches are still to be read. */
let waiting = 0;
const listeners = new Set<() => void>();
const setWaiting = (next: number) => {
  waiting = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useWaiting = () => useSyncExternalStore(subscribe, () => waiting);

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const startWorker = () =>
  new Worker(new URL('./visitWorker.ts', import.meta.url), { type: 'module' });

const ask = (worker: Worker, player: string, text: Uint8Array, seen: Seen) =>
  new Promise<ReadMatch | undefined>((done, failed) => {
    worker.onmessage = ({ data }) => done(trust<ReadMatch | undefined>(data));
    worker.onerror = ({ message }) => failed(new Error(message));
    worker.postMessage({ player, text, seen });
  });

/**
 * Newest first. Gives back where the newest log goes on. Stops early if
 * `isWanted` says so.
 */
export const readOldLogs = async (
  source: string,
  files: string[],
  isWanted: () => boolean,
) => {
  const entered = await api.getEntered();
  const seen = await api.getSeen();
  const isAgain = (await api.getMatches()).some(
    ({ readBy }) => readBy !== READER_VERSION,
  );
  const allAtOnce = isAgain ? AGAIN : FIRST_TIME;
  const { workers, saveEveryMs } = files.length > 1 ? allAtOnce : LAST_LOG;
  setWaiting(0);
  const newest = files.at(-1);
  const left = files.toReversed();
  const visits: { file: string; visit: Visit }[] = [];
  const found: ReadMatch[] = [];
  let end = { rest: 0, player: '' };
  let searching = SEARCHES;
  let reading = workers;

  const search = async () => {
    for (let file = left.shift(); file && isWanted(); file = left.shift()) {
      try {
        const {
          visits: all,
          rest,
          player,
        } = await api.findVisits(source, file);
        if (file === newest) end = { rest, player };
        const isNew = (visit: Visit) => !entered.has(timeOf(visit.entered));
        const added = all.toReversed().filter(isNew);
        visits.push(...added.map((visit) => ({ file, visit })));
        setWaiting(waiting + added.length);
      } catch (error) {
        console.warn('Log not read:', file, error);
      }
    }
    searching -= 1;
  };
  const read = async () => {
    let worker: Worker | undefined;
    while (isWanted() && (visits.length || searching)) {
      const next = visits.shift();
      if (!next) {
        await wait(20);
        continue;
      }
      const { file, visit } = next;
      try {
        const { from, to } = visit;
        const text = await api.readVisit(source, file, from, to);
        worker ??= startWorker();
        const match = await ask(worker, visit.player, text, seen);
        if (match) found.push(match);
      } catch (error) {
        console.warn('Match not read:', file, error);
      }
      setWaiting(waiting - 1);
    }
    worker?.terminate();
    reading -= 1;
  };
  const save = async () => {
    let savedAt = 0;
    while (reading || found.length) {
      const isDue = !reading || Date.now() - savedAt >= saveEveryMs;
      if (found.length && isDue) {
        await api.addMatches(found.splice(0));
        savedAt = Date.now();
      }
      await wait(SAVE_CHECK_MS);
    }
  };
  await Promise.all([
    ...Array.from({ length: SEARCHES }, search),
    ...Array.from({ length: workers }, read),
    save(),
  ]);
  setWaiting(0);
  return end;
};
