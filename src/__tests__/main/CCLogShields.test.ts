import { splitLine } from 'parsing/logLine';
import ShieldTracker from '../../main/CCLogShields';

const S = Date.parse('2026-12-12T06:00:00.000Z');
const A = ['10000001', 'Alice Aa'];
const B = ['10000002', 'Bob Bb'];
const C = ['10000003', 'Cara Cc'];
const D = ['10000004', 'Dan Dd'];
const TURRET = ['40000020', 'Bishop Autoturret'];

const DIAGNOSIS = 'C25';
const AEGIS = 'C98';
const HAIMA = 'C26';

/** `effects` are flags/value pairs. */
const action = (
  src: string[],
  tgt: string[],
  name: string,
  seq: string,
  effects: string[],
) => {
  const f = Array(48).fill('0');
  f[0] = '21';
  [f[2], f[3]] = src;
  f[5] = name;
  [f[6], f[7]] = tgt;
  effects.forEach((e, i) => {
    f[8 + i] = e;
  });
  f[25] = '60000';
  f[44] = seq;
  return splitLine(f.join('|'));
};
const applies = (status: string) => ['100E', `0${status}0000`];
const HIT = ['750003', '0'];
/** Result line, with the shield at `pct`. */
const result = (who: string[], seq: string, pct: number) =>
  splitLine(
    [
      '37',
      'ts',
      who[0],
      who[1],
      seq,
      '60000',
      '60000',
      '10000',
      '10000',
      String(pct),
    ].join('|'),
  );
const statuses = (who: string[], pct: number) => [
  '38',
  'ts',
  who[0],
  who[1],
  '0064',
  '60000',
  '60000',
  '10000',
  '10000',
  String(pct),
];
const gain = (status: string, name: string, src: string[], tgt: string[]) =>
  splitLine(
    [
      '26',
      'ts',
      status,
      name,
      '10.00',
      src[0],
      src[1],
      tgt[0],
      tgt[1],
      '00',
    ].join('|'),
  );
const lose = (status: string, name: string, src: string[], tgt: string[]) =>
  splitLine(
    [
      '30',
      'ts',
      status,
      name,
      '0.00',
      src[0],
      src[1],
      tgt[0],
      tgt[1],
      '00',
    ].join('|'),
  );
const START = splitLine(['33', 'ts', '8003', '40000001'].join('|'));
const END = splitLine(['33', 'ts', '8003', '40000002'].join('|'));

const run = (lines: [number, readonly string[]][]) => {
  const t = new ShieldTracker(S);
  lines.forEach(([ms, f]) => t.add(splitLine(f.join('|')), S + ms));
  return t.result();
};

// N% counts as N + 0.5. With 60,000 max HP, 20% is 12,300 and 5% is 3,300.

test('credits total and effective shielding to the caster', () => {
  const r = run([
    [0, START],
    [1000, action(A, B, 'Eukrasian Diagnosis', '01', applies(DIAGNOSIS))],
    [1100, result(B, '01', 20)],
    [1100, gain(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    // Fully absorbed, 5% left.
    [2000, action(C, B, 'Fire', '02', HIT)],
    [2100, result(B, '02', 5)],
    // The rest expires.
    [9000, lose(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    [9000, statuses(B, 0)],
  ]);
  expect(r['Alice Aa']).toEqual({
    given: 12300,
    effective: 9000,
    absorbed: 0,
    blocked: 0,
    by: { 'Eukrasian Diagnosis': [12300, 9000, 1] },
  });
  expect(r['Bob Bb']).toMatchObject({ given: 0, absorbed: 9000 });
  expect(r['Cara Cc']).toMatchObject({ blocked: 9000 });
});

test('names the shield after the action that applied its status', () => {
  const r = run([
    [1000, action(A, B, 'Pneuma', '01', applies(HAIMA))],
    [1100, result(B, '01', 6)],
    [1100, gain(HAIMA, 'Haima', A, B)],
  ]);
  expect(r['Alice Aa'].by).toEqual({ Pneuma: [3900, 0, 1] });
});

test('counts a barrier that restores itself when broken', () => {
  const r = run([
    [1000, action(A, B, 'Pneuma', '01', applies(HAIMA))],
    [1100, result(B, '01', 6)],
    [1100, gain(HAIMA, 'Haima', A, B)],
    // Breaks and restores itself, so the percentage doesn't change.
    [4000, action(C, B, 'Fire', '02', HIT)],
    [4050, statuses(B, 6)],
    [4050, gain(HAIMA, 'Haima', A, B)],
    [4100, result(B, '02', 6)],
  ]);
  expect(r['Alice Aa']).toMatchObject({ given: 7800, effective: 3900 });
  expect(r['Bob Bb']).toMatchObject({ absorbed: 3900 });
  expect(r['Cara Cc']).toMatchObject({ blocked: 3900 });
});

test('treats a normal barrier being granted again as a recast, not a break', () => {
  const r = run([
    [1000, gain(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    [1000, statuses(B, 13)],
    // Recast without being hit.
    [6000, gain(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    [6000, statuses(B, 13)],
  ]);
  expect(r['Alice Aa']).toEqual({
    given: 8100,
    effective: 0,
    absorbed: 0,
    blocked: 0,
    by: { 'Eukrasian Diagnosis': [8100, 0, 2] },
  });
});

test('uses shields up by priority, not by which is older', () => {
  const r = run([
    // Radiant Aegis is older, but Eukrasian Diagnosis has priority.
    [1000, gain(AEGIS, 'Radiant Aegis', D, B)],
    [1000, statuses(B, 20)],
    [3000, gain(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    [3000, statuses(B, 30)],
    [5000, action(C, B, 'Fire', '03', HIT)],
    [5100, result(B, '03', 15)],
  ]);
  expect(r['Alice Aa']).toMatchObject({ given: 6000, effective: 6000 });
  expect(r['Dan Dd']).toMatchObject({ given: 12300, effective: 3000 });
});

test('splits absorbed damage between casters', () => {
  const r = run([
    [1000, gain(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    [1000, statuses(B, 10)],
    [3000, gain(AEGIS, 'Radiant Aegis', D, B)],
    [3000, statuses(B, 30)],
    [5000, action(C, B, 'Fire', '03', HIT)],
    [5100, result(B, '03', 5)],
  ]);
  expect(r['Alice Aa']).toMatchObject({ given: 6300, effective: 6300 });
  expect(r['Dan Dd']).toMatchObject({ given: 12000, effective: 8700 });
});

test('credits the shield whose status went away, not just the oldest', () => {
  const r = run([
    [1000, gain(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    [1000, statuses(B, 10)],
    [3000, gain(AEGIS, 'Radiant Aegis', D, B)],
    [3000, statuses(B, 20)],
    // Uses up Dan's shield exactly.
    [5000, action(C, B, 'Fire', '03', HIT)],
    [5100, result(B, '03', 10)],
    [5150, lose(AEGIS, 'Radiant Aegis', D, B)],
  ]);
  expect(r['Dan Dd']).toMatchObject({ given: 6000, effective: 6000 });
  expect(r['Alice Aa']).toMatchObject({ given: 6300, effective: 0 });
});

test("gives a turret's shields to its owner", () => {
  const r = run([
    [0, ['03', 'ts', D[0], D[1], '1F', '64', '0000', '28']],
    [0, ['03', 'ts', TURRET[0], TURRET[1], '00', '64', D[0], '00']],
    [1000, action(TURRET, B, 'Aether Mortar', '01', applies('C54'))],
    [1100, result(B, '01', 10)],
    [1100, gain('C54', 'Aether Mortar', TURRET, B)],
  ]);
  expect(r['Dan Dd']).toMatchObject({
    given: 6300,
    by: { 'Aether Mortar': [6300, 0, 1] },
  });
});

test('handles a status line showing the shield gone before the hit result', () => {
  const r = run([
    [1000, gain(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    [1000, statuses(B, 10)],
    [2000, action(C, B, 'Fire', '02', HIT)],
    [2050, statuses(B, 0)],
    [2100, result(B, '02', 0)],
  ]);
  expect(r['Alice Aa']).toMatchObject({ effective: 6300 });
  expect(r['Cara Cc']).toMatchObject({ blocked: 6300 });
});

test('falls back on the action for a barrier status it does not know', () => {
  const r = run([
    [1000, action(A, B, 'New Shield', '01', applies('FFF'))],
    [1100, result(B, '01', 20)],
    [1100, gain('FFF', 'New Barrier', A, B)],
    [3000, statuses(B, 20)],
  ]);
  expect(r['Alice Aa']).toMatchObject({
    given: 12300,
    by: { 'New Shield': [12300, 0, 0] },
  });
});

test('keeps a finished match when the next one starts in the same window', () => {
  const r = run([
    [0, START],
    [1000, gain(AEGIS, 'Radiant Aegis', A, A)],
    [1000, statuses(A, 20)],
    [5000, END],
    [40_000, ['01', 'ts', '472', 'the Red Sands']],
    [70_000, START],
  ]);
  expect(r['Alice Aa']).toMatchObject({ given: 12300 });
});

test('is not thrown off by the previous match ending in the window', () => {
  const r = run([
    [-70_000, END],
    [-60_000, ['01', 'ts', '81', 'Limsa Lominsa Lower Decks']],
    [-40_000, ['01', 'ts', '472', 'the Red Sands']],
    [0, START],
    [1000, gain(AEGIS, 'Radiant Aegis', A, A)],
    [1000, statuses(A, 20)],
  ]);
  expect(r['Alice Aa']).toMatchObject({ given: 12300 });
});

test('ignores shields put up before the gates open', () => {
  const r = run([
    [1000, gain(AEGIS, 'Radiant Aegis', A, A)],
    [1000, statuses(A, 20)],
    [5000, START],
    [6000, action(C, A, 'Fire', '02', HIT)],
    [6100, result(A, '02', 0)],
    [7000, END],
    [8000, gain(AEGIS, 'Radiant Aegis', A, A)],
    [8000, statuses(A, 20)],
  ]);
  // Cast before the match, so it's not "given", but the absorbed part counts.
  expect(r['Alice Aa']).toEqual({
    given: 0,
    effective: 12300,
    absorbed: 12300,
    blocked: 0,
    by: { 'Radiant Aegis': [0, 12300, 0] },
  });
});

test('a Tempera Coat swapped for Tempera Grassa was not absorbed', () => {
  const COAT = '1012';
  const GRASSA = '1013';
  const grassa = (effects: string[]) => {
    const f = action(A, A, 'Tempera Grassa', '03', effects);
    f[4] = '992C';
    return splitLine(f.join('|'));
  };
  const r = run([
    [0, START],
    [1000, action(A, A, 'Tempera Coat', '01', ['E00F', `${COAT}0000`])],
    [1000, gain(COAT, 'Tempera Coat', A, A)],
    [1000, statuses(A, 22)],
    // Hit in flight when Tempera Coat is swapped out.
    [3000, action(C, A, 'Fire', '02', HIT)],
    [3100, grassa([])],
    [3100, statuses(A, 0)],
    [3100, lose(COAT, 'Tempera Coat', A, A)],
    [3200, result(A, '02', 0)],
    // The party shield goes up 1s later and absorbs a hit.
    [4100, grassa(applies(GRASSA))],
    [4200, gain(GRASSA, 'Tempera Grassa', A, A)],
    [4200, statuses(A, 15)],
    [5000, action(C, A, 'Fire', '04', HIT)],
    [5100, result(A, '04', 0)],
  ]);
  expect(r['Alice Aa']).toMatchObject({
    given: 13500 + 9300,
    effective: 9300,
    absorbed: 9300,
  });
  expect(r['Alice Aa'].by['Tempera Coat']).toEqual([13500, 0, 1]);
  expect(r['Cara Cc']).toMatchObject({ blocked: 9300 });
});

test('a shield that ran out just before a hit was not absorbed', () => {
  const r = run([
    [0, START],
    [1000, action(A, B, 'Eukrasian Diagnosis', '01', applies(DIAGNOSIS))],
    [1100, result(B, '01', 20)],
    [1100, gain(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    // Expires after 10s with a hit in flight.
    [11000, action(C, B, 'Fire', '02', HIT)],
    [11100, statuses(B, 0)],
    [11100, lose(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    [11200, result(B, '02', 0)],
  ]);
  expect(r['Alice Aa']).toMatchObject({ given: 12300, effective: 0 });
  expect(r['Cara Cc']?.blocked ?? 0).toBe(0);
});

test('credits what a damage over time tick lost to a shield', () => {
  const tick = Array(20).fill('0');
  [tick[0], tick[2], tick[3], tick[4]] = splitLine(
    ['24', ...B, 'DoT'].join('|'),
  );
  [tick[17], tick[18]] = C;
  const r = run([
    [0, START],
    [500, action(C, A, 'Fire', '00', HIT)],
    [1000, action(A, B, 'Eukrasian Diagnosis', '01', applies(DIAGNOSIS))],
    [1100, result(B, '01', 20)],
    [1100, gain(DIAGNOSIS, 'Eukrasian Diagnosis', A, B)],
    [4000, tick],
    [4100, statuses(B, 15)],
  ]);
  expect(r['Cara Cc']).toMatchObject({ blocked: 3000 });
});
