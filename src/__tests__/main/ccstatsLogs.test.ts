import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  findVisits,
  listLogs,
  openLogs,
  readLogs,
  readVisit,
} from '../../main/ccstats/logs';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logs-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true }));

const write = (name: string, text: string) =>
  fs.writeFileSync(path.join(dir, name), text);

const ME = '02|2027-01-01T20:00:00.0000000+00:00|10000001|Player One|a';
const enter = (zone: string, minute: number) =>
  `01|2027-01-01T20:${minute}:00.0000000+00:00|${zone}|Somewhere|a`;
const PALAISTRA = '408';
const CITY = '81';

test('lists logs by date, whoever wrote them', async () => {
  write('Network_30307_20261225.log', '');
  write('Network_30303_20261226.log', '');
  write('Network_20261224.log', '');
  write('notes.txt', '');
  expect(await listLogs(dir)).toEqual([
    'Network_20261224.log',
    'Network_30307_20261225.log',
    'Network_30303_20261226.log',
  ]);
  expect(await listLogs(path.join(dir, 'missing'))).toEqual([]);
});

test('reads nothing but logs', async () => {
  await expect(findVisits(dir, '../notes.txt')).rejects.toThrow();
});

test('finds the visits to arenas', async () => {
  const name = 'Network_30307_20270101.log';
  const lines = [
    enter(CITY, 10),
    ME,
    enter(PALAISTRA, 11),
    '00|a line of the match',
    // Back after a disconnect.
    enter(PALAISTRA, 12),
    enter(CITY, 13),
    enter(PALAISTRA, 14),
    '00|a second match that is not over',
  ];
  write(name, `${lines.join('\n')}\n`);
  const { visits, rest, player } = await findVisits(dir, name);
  expect(visits).toHaveLength(1);
  expect(visits[0].player.trim()).toBe(ME);
  expect(player.trim()).toBe(ME);
  const { from, to } = visits[0];
  const text = await readVisit(dir, name, from, to);
  expect(Buffer.from(text).toString()).toBe(
    `${lines.slice(2, 6).join('\n')}\n`,
  );
  // Goes on with the second one.
  await openLogs(dir, name, rest);
  const batch = await readLogs();
  expect(batch.text).toBe(`${lines.slice(6).join('\n')}\n`);
});
