import fs from 'fs';
import os from 'os';
import path from 'path';
import { readLog } from '../../parsing/logReader';

let dir: string;
let stop: () => void;
let lines: string[];
const file = (day: number) => path.join(dir, `Network_30009_2026030${day}.log`);
const wait = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iinact-'));
  fs.writeFileSync(file(5), 'old\n');
  lines = [];
  stop = await readLog(
    dir,
    (line) => lines.push(line),
    () => {},
  );
});
afterEach(() => {
  stop();
  fs.rmSync(dir, { recursive: true });
});

it('reads complete new lines', async () => {
  fs.appendFileSync(file(5), 'first\nsec');
  await wait(1500);
  expect(lines).toEqual(['first']);
  fs.appendFileSync(file(5), 'ond\n');
  await wait(1500);
  expect(lines).toEqual(['first', 'second']);
});

it('continues in the next file', async () => {
  fs.appendFileSync(file(5), 'last\n');
  fs.writeFileSync(file(6), 'next\n');
  await wait(1500);
  expect(lines).toEqual(['last', 'next']);
});
