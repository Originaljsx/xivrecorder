import { REPLAY_VERSION } from 'pvp-log';
import { api } from 'ccstats/api';
import { pack, READER_VERSION, type Details } from 'ccstats/data/build';
import type { Match } from 'ccstats/types';

const mockFiles = new Map<string, Uint8Array>();
jest.mock('renderer/ipc', () => ({
  api: {
    readFile: async (name: string) => mockFiles.get(name),
    writeFile: async (name: string, bytes: Uint8Array) => {
      mockFiles.set(name, bytes.slice());
    },
  },
  on: () => undefined,
}));

const match = (id: string, rest: Partial<Match>): Match => ({
  id,
  arena: 'CloudNine',
  matchStart: Number(id),
  winner: 'Astra',
  teams: {},
  ...rest,
});
const details = (length: number, kits: number) =>
  pack({
    timeline: { pickups: Array(kits).fill({ t: 1 }) },
    replay: { length, v: REPLAY_VERSION, actors: [] },
  } as unknown as Details);

test('reading a match again keeps its results and kits', async () => {
  const old = { readBy: READER_VERSION - 1 };
  await api.addMatches([
    {
      match: match('100000', old),
      details: await details(1, 2),
    },
    {
      match: match('900000', { ...old, estimated: true }),
      details: await details(1, 0),
    },
  ]);
  await api.updateMatches(['100000'], () => ({ tags: 'a' }));
  const again = {
    readBy: READER_VERSION,
    estimated: true,
    winner: 'Umbra' as const,
  };
  await api.addMatches([
    { match: match('100500', again), details: await details(2, 0) },
    { match: match('900000', again), details: await details(2, 0) },
  ]);

  const [first, second, ...others] = await api.getMatches();
  expect(others).toEqual([]);
  expect(first).toEqual(match('100000', { readBy: READER_VERSION, tags: 'a' }));
  expect(second).toMatchObject({ winner: 'Umbra', estimated: true });
  const saved = await api.getDetails('100000');
  expect(saved.replay?.length).toBe(2);
  expect(saved.timeline?.pickups).toHaveLength(2);
});
