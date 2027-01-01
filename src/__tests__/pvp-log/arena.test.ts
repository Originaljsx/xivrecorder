import { ArenaTracker } from 'pvp-log/arena';
import { splitLine } from 'pvp-log/line';
import type { Replay, ReplayActor } from 'pvp-log/types';

const S = Date.parse('2026-12-12T06:00:00.000Z');
const A = '10000001';
const B = '10000002';
const NPC = '40000010';

const npc = (name: number, x: number, y: number) =>
  `03|ts|${NPC}||00|1|0000|00||${name}|1|1|1|0|0|||${x}|${y}|0|0|hash`;
const object = (id: string, kind: string, x: number, y: number) =>
  `261|ts|Add|${id}|BNpcID|${kind}|PosX|${x}|PosY|${y}|Type|7|hash`;
const action = (id: number, on: string, flags = '0', value = '0') =>
  `21|ts|${NPC}||${id.toString(16)}||${on}||${flags}|${value}|hash`;
const gained = (status: number, on: string, stacks = '00') =>
  `26|ts|${status.toString(16)}||10.00|E0000000||${on}||${stacks}|hash`;

const run = (lines: [ms: number, line: string][], replay?: Replay) => {
  const tracker = new ArenaTracker(S);
  tracker.add(splitLine('33|ts|80039C68|40000001|12C|hash'), S);
  for (const [ms, line] of lines) tracker.add(splitLine(line), S + ms);
  return tracker.result(replay ?? null);
};

const standing = (id: string, x: number, vit: number[]): ReplayActor => ({
  id,
  name: id,
  kind: 'player',
  pos: [0, x, 0, 0, 0],
  vit,
  tgt: [],
});
const replayOf = (...actors: ReplayActor[]): Replay => ({
  v: 1,
  zone: 0,
  t0: S,
  length: 100_000,
  actors,
  events: [],
});

test('an eruption is one event, and each new stack of Hardcore is another', () => {
  const { events, specials } = run([
    [60_000, npc(11351, 0, 0)],
    [63_000, npc(11351, 10, 0)],
    [70_000, gained(2994, A, '01')],
    [71_000, gained(2994, A, '01')],
    [72_000, gained(2994, A, '02')],
    [72_000, gained(2994, NPC, '02')],
  ]);
  expect(events).toEqual([
    { t: S + 60_000, kind: 'Eruption', players: [], value: 0 },
    { t: S + 70_000, kind: 'BombCore', players: [A], value: 1 },
    { t: S + 72_000, kind: 'BombCore', players: [A], value: 2 },
  ]);
  expect(specials).toEqual([S + 57_000]);
});

test('only those on a feather are listed for the turbulence', () => {
  const { events } = run([
    [70_000, action(28728, B)],
    [70_100, action(28727, A)],
  ]);
  expect(events).toEqual([
    { t: S + 70_000, kind: 'Turbulence', players: [A], value: 0 },
  ]);
});

test('a trick floor flips even if nobody is on it', () => {
  const { events, markers } = run([
    [500, npc(12317, 30, 10)],
    [9000, action(32364, 'E0000000')],
  ]);
  expect(events).toEqual([]);
  expect(markers.find((m) => m.kind === 'Flip')).toMatchObject({
    start: S + 9000,
    x: 30,
    y: 10,
  });
});

test('a kit went to whoever was healed, 30s before it is back', () => {
  const full = [0, 60_000, 60_000, 0];
  const healed = [0, 20_000, 60_000, 0, 40_100, 50_000, 60_000, 0];
  const { pickups } = run(
    [
      [30_000, object('4001', '1EB6A0', 5, 0)],
      [43_300, '261|ts|Remove|4001|hash'],
      [70_000, object('4002', '1EB6A0', 5, 0)],
    ],
    replayOf(standing(A, 5, full), standing(B, 8, healed)),
  );
  expect(pickups).toEqual([{ t: S + 40_000, player: B, x: 8, y: 0 }]);
});

test('gold went to whoever was closest', () => {
  const { markers } = run(
    [
      [80_000, object('4001', '1EB863', 5, 0)],
      [90_000, '261|ts|Remove|4001|hash'],
    ],
    replayOf(standing(A, 6, []), standing(B, 9, [])),
  );
  expect(markers).toMatchObject([
    { kind: 'Gold', start: S + 80_000, end: S + 90_000, player: A },
  ]);
});
