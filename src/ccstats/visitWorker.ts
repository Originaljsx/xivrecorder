/** Reads the match of one visit to an arena. */
import { MatchReader } from 'pvp-log';
import type { ReadMatch } from './api';
import { buildMatch, packDetails } from './data/build';
import { trust } from './trust';

/** Nothing if the match has no start or end. */
const readMatch = async (
  player: string,
  text: Uint8Array,
): Promise<ReadMatch | undefined> => {
  const reader = new MatchReader();
  reader.add(player);
  let log;
  for (const line of new TextDecoder().decode(text).split(/\r?\n/)) {
    log ??= reader.add(line);
  }
  log ??= reader.rest();
  return log && { match: buildMatch(log), details: await packDetails(log) };
};

self.onmessage = async ({ data }: MessageEvent) => {
  const { player, text } = trust<{ player: string; text: Uint8Array }>(data);
  const found = await readMatch(player, text);
  self.postMessage(found, { transfer: found ? [found.details] : [] });
};
