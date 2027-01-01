/** The website's API, for uploads. */
import { net, shell } from 'electron';

const SITE = 'https://ccstats.vercel.app';
const LODESTONE = /^https:\/\/\w+\.finalfantasyxiv\.com\//;
const TIMEOUT_MS = 60_000;
const PATHS = ['register', 'me', 'characters', 'matches'];

export type SiteRequest = {
  method: string;
  /** After /api/v1/. */
  path: string;
  token: string | null;
  body: string | null;
};

/** `status` is 0 if it can't be reached. */
export const callSite = async ({ method, path, token, body }: SiteRequest) => {
  if (!PATHS.includes(path)) {
    throw new Error(`Not a path of the website: ${path}`);
  }
  try {
    const response = await net.fetch(`${SITE}/api/v1/${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body,
      // The token is only for the website.
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { status: response.status, text: await response.text() };
  } catch (error) {
    console.warn('[CCStats] Website', String(error));
    return { status: 0, text: '' };
  }
};

/** In the browser. Only ccstats and the Lodestone. */
export const openLink = (url: string) => {
  if (url.startsWith(`${SITE}/`) || url === SITE || LODESTONE.test(url)) {
    void shell.openExternal(url);
  }
};
