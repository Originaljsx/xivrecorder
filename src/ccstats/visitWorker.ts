/** Reads the match of one visit to an arena. */
import { MatchReader } from 'pvp-log';
import type { ReadMatch } from './api';
import { readMatch, type Seen } from './data/build';
import { trust } from './trust';

/** Nothing if the match has no start or end. */
const readVisit = async (
  player: string,
  text: Uint8Array,
  seen: Seen,
): Promise<ReadMatch | undefined> => {
  const reader = new MatchReader();
  reader.add(player);
  let log;
  for (const line of new TextDecoder().decode(text).split(/\r?\n/)) {
    log ??= reader.add(line);
  }
  log ??= reader.rest();
  return log && readMatch(log, seen);
};

self.onmessage = async ({ data }: MessageEvent) => {
  const { player, text, seen } = trust<{
    player: string;
    text: Uint8Array;
    seen: Seen;
  }>(data);
  const found = await readVisit(player, text, seen);
  self.postMessage(found, { transfer: found ? [found.details] : [] });
};
