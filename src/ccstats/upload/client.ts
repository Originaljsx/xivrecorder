/** The website's API. Goes through src-tauri, which only talks to ccstats. */
import { api } from '../api';
import { parseJson } from '../trust';

export type Result = {
  clientId?: string;
  status: string;
  reason?: string;
};
export type Account = {
  /** Goes in the Lodestone profile, as part of a link. */
  code: string;
  characters: { id: string; name: string; world: string }[];
};

/** `status` is 0 if the website can't be reached. */
export class SiteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

const request = async (
  method: Method,
  path: string,
  token?: string,
  body?: unknown,
) => {
  const { status, text } = await api.callSite({
    method,
    path,
    token: token ?? null,
    body: body === undefined ? null : JSON.stringify(body),
  });
  if (!status) throw new SiteError(0, "Couldn't reach the website.");
  if (status >= 200 && status < 300) return text;
  const reason = () => {
    try {
      return parseJson<{ error?: string }>(text).error;
    } catch {
      return undefined;
    }
  };
  throw new SiteError(status, reason() ?? `Website error ${status}.`);
};

export const client = {
  register: async () =>
    parseJson<{ token: string }>(
      await request('POST', 'register', undefined, {}),
    ).token,
  account: async (token: string) =>
    parseJson<Account>(await request('GET', 'me', token)),
  upload: async (token: string, matches: unknown[]) =>
    parseJson<{ results: Result[] }>(
      await request('POST', 'matches', token, { matches }),
    ).results,
  /** `link` is for characters hidden from the Lodestone's search. */
  check: (token: string, name: string, world: string, link?: string) =>
    request('POST', 'characters', token, { name, world, link }),
  setSharing: (token: string, sharing: boolean) =>
    request('PUT', 'me', token, { sharing }),
  deleteAccount: (token: string) => request('DELETE', 'me', token),
};
