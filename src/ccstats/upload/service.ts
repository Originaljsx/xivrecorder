/**
 * Uploads ranked matches if the player agreed to it. Does the same as the
 * plugin's WebsiteService.cs. Sent matches are marked, so that failed ones are
 * tried again after the next match or when the app starts.
 */
import { useSyncExternalStore } from 'react';
import { api } from '../api';
import periods from '../data/periods.json';
import { t } from '../lang';
import { aliasOf, matchPlayers } from '../stats/match';
import { parseJson } from '../trust';
import type { Match } from '../types';
import { client, SiteError, type Account } from './client';
import { isShareable, matchFor } from './match';

const SITE = 'https://ccstats.vercel.app';
const FIRST_SEASON = '12';
const BATCH = 20;
const BUSY = 429;
const NOT_FOUND = 404;
const UNAUTHORIZED = 401;
const MAX_TRIES = 5;
const MINUTE_MS = 60_000;

type Sharing = {
  /** Undefined until they're asked. */
  matches?: boolean;
  details?: boolean;
  timeline?: boolean;
  /** Epoch ms. Only matches after this are sent. */
  from?: number;
  token?: string;
  /** What the website was last told. */
  told?: boolean;
};

export type Character = {
  name: string;
  world: string;
  /** Their page, once verified. */
  page?: string;
};

type State = {
  sharing: Sharing;
  isBusy: boolean;
  status: string;
  unsent: number;
  characters: Character[];
  /** The last one checked, if the Lodestone's search didn't have it. */
  notFound?: string;
  link?: string;
};

const KEY = 'ccstats.sharing';

let state: State = {
  sharing: parseJson<Sharing>(localStorage.getItem(KEY) ?? '{}'),
  isBusy: false,
  status: '',
  unsent: 0,
  characters: [],
};
const listeners = new Set<() => void>();

const change = (changes: Partial<State>) => {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
};
const keep = (changes: Partial<Sharing>) => {
  const sharing = { ...state.sharing, ...changes };
  localStorage.setItem(KEY, JSON.stringify(sharing));
  change({ sharing });
};

export const useWebsite = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );

/** Refused by the website. Not tried again until the app restarts. */
const refused = new Set<string>();

const since = Date.parse(
  periods.season.find(({ name }) => name === FIRST_SEASON)?.start ?? '',
);
const shareable = async () =>
  (await api.getMatches())
    .filter((m) => isShareable(m) && (m.matchEnd ?? 0) >= since)
    .sort((a, b) => (a.matchEnd ?? 0) - (b.matchEnd ?? 0));

const mark = (which: (match: Match) => boolean, isShared: boolean) =>
  api.getMatches().then((all) =>
    api.updateMatches(
      all.filter((m) => which(m) && !!m.isShared !== isShared).map((m) => m.id),
      () => ({ isShared }),
    ),
  );

const sameName = (a: string | undefined, b: string) =>
  a?.toLowerCase() === b.toLowerCase();
const isVerified = ({ characters }: Account, { localPlayer }: Match) =>
  characters.some((c) => sameName(localPlayer, aliasOf(c)));

const tokenOf = async () => {
  if (state.sharing.token) return state.sharing.token;
  const token = await client.register();
  keep({ token });
  return token;
};

/** Everyone they played as, most played first. */
const played = (matches: Match[]) => {
  const games = new Map<string, { name: string; world: string; n: number }>();
  for (const match of matches) {
    const local = matchPlayers(match).find(
      (p) => aliasOf(p) === match.localPlayer,
    );
    if (!local) continue;
    const key = aliasOf(local).toLowerCase();
    const { name, world } = local;
    const n = (games.get(key)?.n ?? 0) + 1;
    games.set(key, { name, world, n });
  }
  return [...games.values()]
    .sort((a, b) => b.n - a.n)
    .map(({ name, world }) => ({ name, world }));
};

const load = async () => {
  const { matches: isOn = false, token: known } = state.sharing;
  const matches = await shareable();
  // Without any ranked matches yet, whoever played the last one.
  const latest = (await api.getMatches()).toSorted(
    (a, b) => (b.matchEnd ?? 0) - (a.matchEnd ?? 0),
  );
  const ranked = played(matches);
  const characters = ranked.length ? ranked : played(latest.slice(0, 1));
  change({ characters });
  // They never agreed, so there's nothing to tell the website.
  if (!isOn && !known) return;
  const token = await tokenOf();
  if ((state.sharing.told ?? true) !== isOn) {
    await client.setSharing(token, isOn);
    keep({ told: isOn });
  }
  const account = await client.account(token);
  change({
    link: `${SITE}/v/${account.code}`,
    characters: characters.map((c) => {
      const id = account.characters.find((a) =>
        sameName(aliasOf(a), aliasOf(c)),
      )?.id;
      return id ? { ...c, page: `${SITE}/players/${id}` } : c;
    }),
    unsent: matches.filter(
      (m) => !m.isShared && !refused.has(m.id) && isVerified(account, m),
    ).length,
  });
};

const contentOf = async (match: Match) => {
  const { details = false, timeline = false } = state.sharing;
  return matchFor(match, details ? await api.getDetails(match.id) : {}, {
    details,
    timeline,
  });
};

const uploadBatch = async (
  token: string,
  matches: unknown[],
  onBusy: () => void,
) => {
  for (let tries = 0; ; tries += 1) {
    try {
      return await client.upload(token, matches);
    } catch (error) {
      const isBusy = error instanceof SiteError && error.status === BUSY;
      if (!isBusy || tries >= MAX_TRIES) throw error;
      onBusy();
      await new Promise((done) => setTimeout(done, MINUTE_MS));
    }
  }
};

const uploadAll = async (waiting: Match[], token: string) => {
  let sent = 0;
  let reason: string | undefined;
  let turnedDown = 0;
  for (let i = 0; i < waiting.length; i += BATCH) {
    // Turned off in the meantime.
    if (!state.sharing.matches) break;
    change({ status: t('Uploading {0}/{1}...', sent, waiting.length) });
    const contents = [];
    for (const match of waiting.slice(i, i + BATCH))
      contents.push(await contentOf(match));
    const results = await uploadBatch(token, contents, () =>
      change({
        status: t(
          'Uploaded {0}/{1}. The website is busy, retrying in a minute.',
          sent,
          waiting.length,
        ),
      }),
    );
    const accepted = new Set<string>();
    for (const { clientId = '', status, reason: why } of results) {
      if (status === 'rejected') {
        refused.add(clientId);
        turnedDown += 1;
        reason ??= why;
      } else if (status === 'created' || status === 'duplicate')
        accepted.add(clientId);
    }
    await mark((m) => accepted.has(m.id), true);
    sent += accepted.size;
  }
  const refusal = t(
    'The website refused {0} ({1}).',
    turnedDown,
    t(reason ?? ''),
  );
  change({
    status: [t('Uploaded matches: {0}.', sent), turnedDown ? refusal : '']
      .join(' ')
      .trim(),
  });
};

const send = async () => {
  const { matches: isOn, from = Date.now() } = state.sharing;
  if (isOn) {
    const waiting = (await shareable()).filter(
      (m) => !m.isShared && (m.matchEnd ?? 0) >= from && !refused.has(m.id),
    );
    if (waiting.length) {
      const token = await tokenOf();
      // The website doesn't take matches of characters that aren't verified.
      const account = await client.account(token);
      const ready = waiting.filter((m) => isVerified(account, m));
      if (ready.length) await uploadAll(ready, token);
    }
  }
  await load();
};

const failed = async (error: unknown) => {
  if (!(error instanceof SiteError)) {
    console.warn('Website:', error);
    change({ status: t('Something went wrong.') });
    return;
  }
  // The site's text is written for the plugin.
  const text = error.message.replace(
    ' This needs the latest plugin version.',
    '',
  );
  change({ status: t(text) });
  if (error.status !== UNAUTHORIZED) return;
  // The token isn't valid anymore. A new one is made next time.
  keep({ token: undefined, told: undefined });
  change({ link: undefined });
  await mark(() => true, false);
};

/** One at a time. */
let working: Promise<void> = Promise.resolve();
const run = (work: () => Promise<void>) => {
  working = working.then(async () => {
    change({ isBusy: true });
    try {
      await work();
    } catch (error) {
      await failed(error);
    }
    change({ isBusy: false });
  });
};

const sendAgain = () =>
  run(async () => {
    await mark(() => true, false);
    await send();
  });

export const website = {
  /** If sharing is off, only tells the website that. */
  sendNew: () => run(send),
  refresh: () => run(load),
  /** Only for new matches. Older ones are sent on request. */
  setSharing: (isOn: boolean) => {
    const { from, details, timeline } = state.sharing;
    keep({
      matches: isOn,
      ...(isOn && {
        from: from ?? Date.now(),
        details: details ?? true,
        timeline: timeline ?? true,
      }),
    });
    run(send);
  },
  /** Turning these on sends the matches again. */
  setDetails: (isOn: boolean) => {
    keep({ details: isOn });
    if (isOn) sendAgain();
  },
  setTimeline: (isOn: boolean) => {
    keep({ timeline: isOn });
    if (isOn) sendAgain();
  },
  sendPast: () => {
    keep({ from: 0 });
    run(send);
  },
  check: ({ name, world }: Character, link?: string) =>
    run(async () => {
      change({ status: t('Checking {0}...', name) });
      const alias = aliasOf({ name, world });
      try {
        await client.check(await tokenOf(), name, world, link);
        change({ notFound: undefined });
      } catch (error) {
        if (error instanceof SiteError && error.status === NOT_FOUND)
          change({ notFound: alias });
        throw error;
      }
      if (state.sharing.matches) {
        keep({ from: 0 });
        // What was sent before this isn't on the website.
        await mark((m) => sameName(m.localPlayer, alias), false);
      }
      await send();
      change({
        status: t(
          '{0} is verified. You can remove the link from your profile.',
          name,
        ),
      });
    }),
  deleteData: () =>
    run(async () => {
      keep({ matches: false });
      if (state.sharing.token) await client.deleteAccount(state.sharing.token);
      keep({ token: undefined, told: undefined, from: undefined });
      change({ link: undefined });
      await mark(() => true, false);
      await load();
      change({
        status: t('Your website data was deleted and sharing is off.'),
      });
    }),
};
