import { splitLine } from 'pvp-log/line';

import { ReplayBuilder, decodeEffect } from 'pvp-log/replay';

const S = Date.parse('2026-12-12T06:00:00.000Z');
const A = ['10000001', 'Alice Aa'];
const B = ['10000002', 'Bob Bb'];
const CRYSTAL = ['40000010', 'Tactical Crystal'];

const add = (b: ReplayBuilder, ms: number, line: string) =>
  b.add(splitLine(line), S + ms);

const combatant = (who: string[], job: string, x: number, y: number) =>
  `03|ts|${who[0]}|${who[1]}|${job}|64|0000|28|World|0|0|60000|60000|10000|10000|||${x}|${y}|1.50|0.00|hash`;

const ability = (
  src: string[],
  tgt: string[],
  action: string[],
  effect: [string, string],
  tgtHp: number,
  seq = '0001',
  type = '21',
) => {
  const f = Array(48).fill('0');
  f[0] = type;
  f[1] = 'ts';
  [f[2], f[3]] = src;
  [f[4], f[5]] = action;
  [f[6], f[7]] = tgt;
  [f[8], f[9]] = effect;
  f[24] = String(tgtHp);
  f[25] = '60000';
  f[26] = '8000';
  f[27] = '10000';
  [f[30], f[31], f[32], f[33]] = ['5.00', '6.00', '1.50', '1.00'];
  f[34] = '50000';
  f[35] = '60000';
  f[36] = '9000';
  f[37] = '10000';
  [f[40], f[41], f[42], f[43]] = ['1.00', '2.00', '1.50', '0.50'];
  f[44] = seq;
  return f.join('|');
};

const build = () => {
  const b = new ReplayBuilder(S + 40_000);
  // Someone in the city before the match.
  add(b, 0, combatant(['10000099', 'City Person'], '13', 0, 0));
  add(b, 5000, '01|ts|472|the Red Sands|hash');
  add(b, 5100, combatant(A, '17', -80, 10));
  add(b, 5100, combatant(B, '21', 80, -10));
  add(
    b,
    5100,
    `03|ts|${CRYSTAL[0]}|${CRYSTAL[1]}|00|1|0000|00||11350|14470|100|100|100|10000|||0.00|0.00|1.50|-0.00|hash`,
  );
  add(b, 40_000, '33|ts|80039C68|40000001|12C|00|00|00|hash');
  add(
    b,
    41_000,
    `261|ts|Change|${A[0]}|Heading|1.5000|PosX|-70.0000|PCTargetID|${B[0]}|hash`,
  );
  add(
    b,
    42_000,
    `270|ts|${CRYSTAL[0]}|-1.5709|0000|002D|-10.0000|0.0000|1.5000|hash`,
  );
  add(
    b,
    43_000,
    `20|ts|${A[0]}|${A[1]}|723A|Fall Malefic|${B[0]}|${B[1]}|1.440|-70.00|10.00|1.50|1.50|hash`,
  );
  add(
    b,
    44_400,
    ability(A, B, ['723A', 'Fall Malefic'], ['750003', '1F400000'], 60000),
  );
  add(
    b,
    45_000,
    `26|ts|BEE|Guard|4.00|${B[0]}|${B[1]}|${B[0]}|${B[1]}|00|60000|60000|hash`,
  );
  add(
    b,
    46_000,
    `30|ts|BEE|Guard|0.00|${B[0]}|${B[1]}|${B[0]}|${B[1]}|00|60000|60000|hash`,
  );
  add(
    b,
    47_000,
    ability(
      A,
      B,
      ['A209', 'Frost Star'],
      ['750003', '2EE00000'],
      0,
      '0002',
      '22',
    ),
  );
  add(
    b,
    47_000,
    ability(A, A, ['A209', 'Frost Star'], ['0', '0'], 50000, '0002', '22'),
  );
  add(b, 49_000, `25|ts|${B[0]}|${B[1]}|${A[0]}|${A[1]}|hash`);
  add(b, 300_000, '33|ts|80039C68|40000002|12|00|00|00|hash');
  add(b, 320_000, '01|ts|81|Limsa Lominsa Lower Decks|hash');
  add(b, 321_000, combatant(['10000098', 'Later Person'], '13', 0, 0));
  return b;
};

test('decodes damage, heals and large values', () => {
  expect(decodeEffect(splitLine(['750003', '1F400000'].join('|')), 0)).toEqual([
    8000, 1,
  ]);
  expect(decodeEffect(splitLine(['4', '03E80000'].join('|')), 0)).toEqual([
    1000, 2,
  ]);
  // 0x0186A0 = 100000, byte-scrambled.
  expect(decodeEffect(splitLine(['750003', '86A14001'].join('|')), 0)).toEqual([
    100000, 1,
  ]);
  expect(decodeEffect(splitLine(['F', '10E28000'].join('|')), 0)).toEqual([
    0, 0,
  ]);
});

test('builds a replay of only the match', () => {
  const b = build();
  const r = b.build()!;
  expect(r.zone).toBe(0x472);
  expect(r.actors.map((a) => a.name)).toEqual([
    'Alice Aa',
    'Bob Bb',
    'Tactical Crystal',
  ]);
  expect(r.t0).toBe(S + 5100);
  expect(r.start).toBe(40_000 - 5100);
  expect(r.end).toBe(300_000 - 5100);

  const [alice, bob, crystal] = r.actors;
  expect(alice.job).toBe(0x17);
  expect(crystal.kind).toBe('crystal');
  // Memory lines only have what changed.
  expect(alice.pos.slice(5, 10)).toEqual([41_000 - 5100, -70, 10, 1.5, 1.5]);
  expect(alice.tgt).toEqual([41_000 - 5100, 1]);
  expect(crystal.pos.slice(-5)).toEqual([42_000 - 5100, -10, 0, 1.5, -1.57]);
  // Killing blow.
  expect(bob.vit.slice(-4)).toEqual([47_000 - 5100, 0, 60000, 8000]);
});

test('keeps the shield of a player each time it changes', () => {
  const b = build();
  const result = (shield: string) =>
    `37|ts|${A[0]}|${A[1]}|0001|50000|60000|9000|10000|${shield}||1|2|1.5|0|hash`;
  const c = new ReplayBuilder(S + 40_000);
  add(c, 5000, '01|ts|472|the Red Sands|hash');
  add(c, 5100, combatant(A, '17', -80, 10));
  add(c, 40_000, '33|ts|80039C68|40000001|12C|00|00|00|hash');
  add(c, 41_000, result('0'));
  add(c, 42_000, result('20'));
  add(c, 43_000, result('20'));
  add(c, 44_000, result(''));
  add(c, 45_000, result('0'));
  add(c, 300_000, '33|ts|80039C68|40000002|12|00|00|00|hash');
  expect(c.build()!.actors[0].shield).toEqual([
    42_000 - 5100,
    20,
    45_000 - 5100,
    0,
  ]);
  expect(b.build()!.actors[0].shield).toBeUndefined();
});

test('records casts, actions, statuses and knockouts', () => {
  const r = build().build()!;
  const at = (ms: number) => ms - 5100;
  expect(r.events).toEqual([
    {
      t: at(43_000),
      k: 'c',
      s: 0,
      id: 0x723a,
      g: 1,
      d: 1.44,
    },
    {
      t: at(44_400),
      k: 'a',
      s: 0,
      id: 0x723a,
      g: [[1, 8000, 1]],
    },
    { t: at(45_000), k: 's', s: 1, id: 0xbee, g: 1, d: 4 },
    { t: at(46_000), k: 'r', s: 1, id: 0xbee },
    // Both AoE lines are merged, and the self hit without effect is dropped.
    {
      t: at(47_000),
      k: 'a',
      s: 0,
      id: 0xa209,
      g: [[1, 12000, 1]],
    },
    { t: at(49_000), k: 'd', s: 1, g: 0 },
  ]);
});

test('knows a use from the hit that follows', () => {
  const c = new ReplayBuilder(S + 40_000);
  add(c, 5000, '01|ts|472|the Red Sands|hash');
  add(c, 5100, combatant(A, '17', -80, 10));
  // The end of two lines from a real log.
  const line = (seq: string, end: string) =>
    `${ability(A, A, ['7180', 'Purify'], ['0', '0'], 50000, seq).split('|').slice(0, 45).join('|')}|${end}|hash`;
  add(c, 50_000, line('6302', '0|1|00||01|7235|7235|0.600|E85D'));
  add(c, 50_500, line('6313', '0|1|00||01|7235|7235|0.100|0000'));
  expect(c.build()!.events.map((e) => 'u' in e)).toEqual([true, false]);
});

test('returns null when the window holds no players', () => {
  const b = new ReplayBuilder(S);
  add(b, 0, '01|ts|472|the Red Sands|hash');
  expect(b.build()).toBeNull();
});

test('puts Doton under the ninja, as its line has no position', () => {
  const c = new ReplayBuilder(S + 40_000);
  add(c, 5000, '01|ts|472|the Red Sands|hash');
  add(c, 5100, combatant(A, '1E', -80, 10));
  const extra = (id: string) =>
    `264|ts|${A[0]}|${id}|00000A3B|0||||1.499|${A[0]}|hash`;
  add(c, 50_000, extra('734A'));
  // Salted Earth has a position, so lines without one are ignored.
  add(c, 51_000, extra('71A6'));
  expect(c.build()!.events.filter((e) => e.k === 'p')).toEqual([
    { t: 44_900, k: 'p', s: 0, id: 29514, x: -80, y: 10 },
  ]);
});

test('keeps where Mesotes was put and moved to, and Seraph', () => {
  const c = new ReplayBuilder(S + 40_000);
  add(c, 5000, '01|ts|472|the Red Sands|hash');
  add(c, 5100, combatant(A, '28', -80, 10));
  const extra = (id: string, flag: string, at: string) =>
    `264|ts|${A[0]}|${id}|00000A3B|${flag}|${at}|0.000|${A[0]}|hash`;
  add(c, 50_000, extra('7252', '1', '12.345|-6.000|1.500'));
  add(c, 55_000, extra('7253', '1', '20.000|-8.000|1.500'));
  add(c, 55_500, extra('7235', '1', '3.000|4.000|1.500'));
  // No circle, then one without a position.
  add(c, 56_000, extra('723A', '1', '1.000|2.000|1.500'));
  add(c, 57_000, extra('7253', '0', '||'));
  expect(c.build()!.events.filter((e) => e.k === 'p')).toEqual([
    { t: 44_900, k: 'p', s: 0, id: 29266, x: 12.35, y: -6 },
    { t: 49_900, k: 'p', s: 0, id: 29267, x: 20, y: -8 },
    { t: 50_400, k: 'p', s: 0, id: 29237, x: 3, y: 4 },
  ]);
});

test('knows when players left and came back, but not after the match', () => {
  const c = new ReplayBuilder(S + 40_000);
  const remove = (who: string[]) =>
    `04|ts|${who[0]}|${who[1]}|17|64|0000|28|World|0|0|0|60000|10000|10000|||0.00|0.00|1.50|0.00|hash`;
  add(c, 5000, '01|ts|472|the Red Sands|hash');
  add(c, 5100, combatant(A, '17', -80, 10));
  add(c, 5100, combatant(B, '21', 80, -10));
  add(c, 40_000, '33|ts|80039C68|40000001|12C|00|00|00|hash');
  add(c, 60_000, remove(A));
  add(c, 80_000, combatant(A, '17', -80, 10));
  add(c, 90_000, remove(A));
  add(c, 100_000, '33|ts|80039C68|40000002|12|00|00|00|hash');
  add(c, 101_000, remove(B));
  const [a, b] = c.build()!.actors;
  expect(a.away).toEqual([54_900, 74_900, 84_900]);
  expect(b.away).toBeUndefined();
});

test('keeps target marks, by the ID of the player they are on', () => {
  const c = new ReplayBuilder(S + 40_000);
  add(c, 5000, '01|ts|472|the Red Sands|hash');
  add(c, 5100, combatant(A, '17', -80, 10));
  add(c, 5100, combatant(B, '21', 80, -10));
  // Lines from a real log. The name can be out of date.
  add(c, 60_000, `29|ts|Add|0|${A[0]}|${A[1]}|${B[0]}|Someone Else|hash`);
  add(c, 65_000, `29|ts|Delete|0|${A[0]}|${A[1]}|${B[0]}||hash`);
  add(c, 65_000, `29|ts|Add|0|${A[0]}|${A[1]}|10000099|Not Here|hash`);
  const r = c.build()!;
  expect(r.events.filter((e) => e.k === 'm')).toEqual([
    { t: 54_900, k: 'm', s: 1, id: 0, on: true },
    { t: 59_900, k: 'm', s: 1, id: 0, on: false },
  ]);
  expect(r.actors[1].name).toBe('Bob Bb');
});

test('puts circles at the caster if the log has no places', () => {
  const line = `${ability(A, A, ['734A', 'Doton'], ['0', '0'], 50000, '6302').split('|').slice(0, 45).join('|')}|0|1|00||01|734A|734A|0.600|E85D|hash`;
  const places = (...more: string[]) => {
    const c = new ReplayBuilder(S + 40_000);
    add(c, 5000, '01|ts|472|the Red Sands|hash');
    add(c, 5100, combatant(A, '1E', -80, 10));
    for (const l of [line, ...more]) add(c, 50_000, l);
    return c.build()!.events.filter((e) => e.k === 'p');
  };
  expect(places()).toEqual([
    expect.objectContaining({ t: 44_900, s: 0, id: 29514 }),
  ]);
  const extra = `264|ts|${A[0]}|734A|00000A3B|0||||1.499|${A[0]}|hash`;
  expect(places(extra)).toHaveLength(1);
});
