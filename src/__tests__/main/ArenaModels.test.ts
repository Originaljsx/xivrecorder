import fs from 'fs';
import os from 'os';
import path from 'path';
import { net } from 'electron';
import ArenaModels from '../../main/ArenaModels';

let mockDir: string;
jest.mock('electron', () => ({
  app: { getPath: () => mockDir },
  net: { fetch: jest.fn() },
}));

const fetch = net.fetch as jest.Mock;
const file = (name: string) => path.join(mockDir, 'cc-arenas', name);
const model = Buffer.from('glTF and the rest');
const answer = (status: number, body = model) => ({
  ok: status === 200,
  status,
  arrayBuffer: async () => new Uint8Array(body).buffer,
  headers: new Map([['etag', '"a"']]),
});
const text = (bytes: Uint8Array | null) =>
  bytes && Buffer.from(bytes).toString();

beforeEach(() => {
  mockDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arenas-'));
  fetch.mockReset();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => fs.rmSync(mockDir, { recursive: true }));

test('downloads an arena once and removes the old ones', async () => {
  fs.mkdirSync(path.join(mockDir, 'cc-arenas'));
  fs.writeFileSync(file('1032-v1.glb'), 'old');
  const arenas = new ArenaModels();
  fetch.mockResolvedValueOnce(answer(200));
  expect(text(await arenas.get(1032))).toBe(model.toString());
  expect(fs.readdirSync(path.join(mockDir, 'cc-arenas')).sort()).toEqual([
    'Palaistra.glb',
    'Palaistra.glb.etag',
  ]);

  // The custom match zone has the same arena.
  fetch.mockResolvedValueOnce(answer(304));
  expect(text(await arenas.get(1058))).toBe(model.toString());
  expect(fetch.mock.calls[1][1].headers).toEqual({ 'If-None-Match': '"a"' });
});

test('uses the saved arena when offline', async () => {
  const arenas = new ArenaModels();
  fetch.mockRejectedValueOnce(new Error('offline'));
  expect(await arenas.get(1138)).toBeNull();
  fetch.mockResolvedValueOnce(answer(200));
  await arenas.get(1138);
  fetch.mockRejectedValueOnce(new Error('offline'));
  expect(text(await arenas.get(1138))).toBe(model.toString());
});

test('ignores pages that are not models, and unknown zones', async () => {
  const arenas = new ArenaModels();
  fetch.mockResolvedValueOnce(answer(200, Buffer.from('<html>')));
  expect(await arenas.get(1034)).toBeNull();
  expect(await arenas.get(1)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('downloads the crystal and the creatures, and nothing else', async () => {
  const arenas = new ArenaModels();
  fetch.mockResolvedValueOnce(answer(200));
  expect(text(await arenas.getModel('crystal'))).toBe(model.toString());
  expect(fetch.mock.calls[0][0]).toMatch(/\/models\/crystal\.glb$/);
  expect(await arenas.getModel('../arenas/Palaistra')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});
