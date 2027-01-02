/** Reads the matches that are already in the logs, several at once. */
import { timeOf } from 'pvp-log';
import type { Visit } from 'main/ccstats/logs';
import { api, type ReadMatch } from './api';
import type { Seen } from './data/build';
import { trust } from './trust';

/** Leaves something for the game. */
const WORKERS = Math.min(Math.max(navigator.hardwareConcurrency - 1, 2), 16);
const SEARCHES = 3;
/** The page is drawn again each time. */
const SAVE_EVERY_MS = 400;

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
  const newest = files.at(-1);
  const left = files.toReversed();
  const visits: { file: string; visit: Visit }[] = [];
  const found: ReadMatch[] = [];
  let end = { rest: 0, player: '' };
  let searching = SEARCHES;
  let reading = WORKERS;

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
      } catch (error) {
        console.warn('Log not read:', file, error);
      }
    }
    searching -= 1;
  };
  const read = async () => {
    const worker = startWorker();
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
        const match = await ask(worker, visit.player, text, seen);
        if (match) found.push(match);
      } catch (error) {
        console.warn('Match not read:', file, error);
      }
    }
    worker.terminate();
    reading -= 1;
  };
  const save = async () => {
    while (reading || found.length) {
      if (found.length) await api.addMatches(found.splice(0));
      await wait(SAVE_EVERY_MS);
    }
  };
  await Promise.all([
    ...Array.from({ length: SEARCHES }, search),
    ...Array.from({ length: WORKERS }, read),
    save(),
  ]);
  return end;
};
