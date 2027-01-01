/**
 * Reads the log of ACT or IINACT while the app is open and saves the matches in
 * it.
 */
import { MatchReader, type LogMatch } from 'pvp-log';
import { on } from 'renderer/ipc';
import { getSettings } from 'renderer/store';
import { api } from './api';
import { READER_VERSION } from './data/build';
import { readOldLogs } from './oldLogs';
import { website } from './upload/service';

/** Without the results screen, a match is saved once it can't come anymore. */
const RESULTS_WAIT_MS = 30_000;

/** Without new lines, the match is over. */
const QUIET_MS = 5000;

const lastLogKey = (source: string) =>
  `ccstats.lastLog.${READER_VERSION}.${source}`;
const RETRY_MS = 5000;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export const startReader = async () => {
  let reader = new MatchReader();
  /** As in the settings. */
  let source: string | undefined;
  let last: LogMatch | undefined;
  let readAt = 0;

  const save = async (match: LogMatch) => {
    await api.saveMatch(match);
    website.sendNew();
    await api.refreshPlugin();
  };
  const ended = (match: LogMatch) => {
    last = match;
    const isOld = Date.now() - match.end > RESULTS_WAIT_MS;
    if (isOld) return api.saveMatch(match);
    setTimeout(() => void save(match), RESULTS_WAIT_MS);
    return undefined;
  };

  void api.refreshPlugin();
  on('focus', (isFocused) => {
    if (isFocused) void api.refreshPlugin();
  });
  api.watchResults(() => {
    // They can also come before the end of the match does.
    if (last) void save(last);
  });
  website.sendNew();
  const open = async () => {
    const { iinactLogPath: logs } = getSettings();
    if (source === logs) return;
    const all = await api.listLogs(logs);
    const since = all.indexOf(localStorage.getItem(lastLogKey(logs)) ?? '');
    const isWanted = () => getSettings().iinactLogPath === logs;
    const files = all.slice(Math.max(since, 0));
    const { rest, player } = await readOldLogs(logs, files, isWanted);
    if (!isWanted()) return;
    const newest = files.at(-1) ?? '';
    await api.openLogs(logs, newest, rest);
    localStorage.setItem(lastLogKey(logs), newest);
    source = logs;
    reader = new MatchReader();
    reader.add(player);
  };
  const readNext = async () => {
    await open();
    if (source !== getSettings().iinactLogPath) return;
    const { file, text } = await api.readLogs();
    if (file && source) localStorage.setItem(lastLogKey(source), file);
    if (text) readAt = Date.now();
    const rest = Date.now() - readAt > QUIET_MS && reader.rest();
    if (rest) await ended(rest);
    for (const line of text.split(/\r?\n/)) {
      const match = reader.add(line);
      if (match) await ended(match);
    }
  };
  for (;;) {
    try {
      await readNext();
    } catch (error) {
      console.warn('Log not read:', error);
      await wait(RETRY_MS);
    }
  }
};
