import { splitLine } from 'pvp-log/line';
import { TotalsTracker } from 'pvp-log/totals';

const S = Date.parse('2026-12-12T06:00:00.000Z');
const A = '10000001';
const B = '10000002';
const FOE = '10000003';
const BIOLYSIS = 3089;
const RECITATION = 3094;

const hex = (n: number) => n.toString(16).toUpperCase();
const hit = (
  src: string,
  tgt: string,
  damage: number,
  status?: number,
  low = '',
) => {
  const f = Array(48).fill('0');
  [f[0], f[2], f[4], f[6]] = ['21', src, '1', tgt];
  if (damage) [f[8], f[9]] = ['3', `${hex(damage).padStart(4, '0')}0000`];
  if (status)
    [f[10], f[11]] = [`${low}0E`, `${hex(status).padStart(4, '0')}0000`];
  return f;
};
const gain = (status: number, src: string, tgt: string, secs = '12.00') => [
  '26',
  'ts',
  hex(status),
  '',
  secs,
  src,
  '',
  tgt,
  '',
  '00',
];
const tick = (tgt: string, amount: number) => {
  const f = Array(20).fill('');
  [f[0], f[2], f[4], f[5], f[6], f[17]] = [
    '24',
    tgt,
    'DoT',
    '0',
    hex(amount),
    tgt,
  ];
  return f;
};
const ko = (tgt: string, by = 'E0000000') => ['25', 'ts', tgt, '', by, ''];

/** Seconds since the start, and the line. */
const scores = (...lines: [number, string[]][]) => {
  const t = new TotalsTracker(S);
  t.add(splitLine('33|ts|8003|40000001'), S);
  lines.forEach(([s, f]) => t.add(splitLine(f.join('|')), S + s * 1000));
  const result = t.result();
  return (id: string) => result[id].scores;
};

describe('TotalsTracker', () => {
  it('counts what a barrier took off a tick', () => {
    const of = scores(
      [1, gain(BIOLYSIS, A, FOE)],
      [3, tick(FOE, 3000)],
      [6, tick(FOE, 400)],
      [9, tick(FOE, 0)],
    );
    expect(of(A).damageDealt).toBe(9000);
    expect(of(FOE).damageTaken).toBe(9000);
  });

  it('keeps the boost from when the status was applied', () => {
    const of = scores(
      [1, gain(RECITATION, A, A)],
      [2, hit(A, FOE, 0, BIOLYSIS, '94')],
      [2.1, ['30', 'ts', hex(RECITATION), '', '0.00', A, '', A, '', '00']],
      [3, gain(BIOLYSIS, A, FOE)],
      [4, tick(FOE, 0)],
    );
    expect(of(A).damageDealt).toBe(4500);
  });

  it('spreads Biolysis with the damage it has', () => {
    const spread = (tgt: string, index: number, low?: string) => {
      const f = hit(A, tgt, 0, low ? BIOLYSIS : undefined, low);
      [f[4], f[45]] = [hex(29234), `${index}`];
      return f;
    };
    const of = scores(
      [1, gain(RECITATION, A, A)],
      [2, hit(A, FOE, 0, BIOLYSIS, '94')],
      [2.1, ['30', 'ts', hex(RECITATION), '', '0.00', A, '', A, '', '00']],
      [2.1, gain(BIOLYSIS, A, FOE)],
      [3, spread(FOE, 0)],
      [3, spread(B, 1, '94')],
      [3.1, gain(BIOLYSIS, A, B, '10.00')],
      [5, tick(B, 0)],
    );
    expect(of(B).damageTaken).toBe(4500);
  });

  it('leaves out ticks after the status is gone', () => {
    const of = scores(
      [1, gain(BIOLYSIS, A, FOE)],
      [3, tick(FOE, 3000)],
      [4, ['30', 'ts', hex(BIOLYSIS), '', '0.00', A, '', FOE, '', '00']],
      [4.5, tick(FOE, 0)],
    );
    expect(of(A).damageDealt).toBe(3000);
  });

  it("leaves out hits of someone who was KO'd already", () => {
    const of = scores(
      [1, hit(A, FOE, 100)],
      [5, hit(A, FOE, 200)],
      [7, ko(A, FOE)],
    );
    expect(of(A).damageDealt).toBe(100);
    expect(of(FOE).damageTaken).toBe(100);
  });

  it('gives the KO to the last one to hurt them if the log has nobody', () => {
    const of = scores(
      [1, hit(B, FOE, 100)],
      [1, gain(BIOLYSIS, A, FOE)],
      [4, tick(FOE, 3000)],
      [5, ko(FOE)],
    );
    expect(of(A)).toMatchObject({ kills: 1, assists: 0 });
    expect(of(B)).toMatchObject({ kills: 0, assists: 1 });
  });

  it('gives the KO to the hit that took them to 0 HP', () => {
    const withSequence = (f: string[], sequence: string) => {
      f[44] = sequence;
      return f;
    };
    const of = scores(
      [1, withSequence(hit(A, FOE, 100), '0000A02F')],
      [1.1, withSequence(hit(B, FOE, 100), '0000A030')],
      [1.2, ['37', 'ts', FOE, '', '0000A02F', '0', '60000']],
      [1.3, ['37', 'ts', FOE, '', '0000A030', '0', '60000']],
      [3, ko(FOE)],
    );
    expect(of(A)).toMatchObject({ kills: 1, assists: 0 });
    expect(of(B)).toMatchObject({ kills: 0, assists: 1 });
  });

  it('leaves out hits that land after the end', () => {
    const t = new TotalsTracker(S);
    const late = hit(A, FOE, 100);
    late[44] = '0000A02F';
    [splitLine('33|ts|8003|40000001'), late].forEach((f) =>
      t.add(splitLine([...f].join('|')), S),
    );
    t.landedLate(splitLine(`37|ts|${FOE}||0000A02F|500|60000`));
    const { [A]: attacker, [FOE]: foe } = t.result();
    expect([attacker.scores.damageDealt, foe.scores.damageTaken]).toEqual([
      0, 0,
    ]);
  });

  it('gives an assist for a status on the one with the KO', () => {
    const of = scores(
      [1, hit(B, FOE, 100)],
      [20, gain(1, B, A)],
      [25, hit(A, FOE, 100)],
      [26, ko(FOE, A)],
      [50, hit(A, FOE, 100)],
      [51, ko(FOE, A)],
    );
    expect(of(A).kills).toBe(2);
    expect(of(B).assists).toBe(1);
  });

  it('has reflected damage as an ability of the one who reflected it', () => {
    const t = new TotalsTracker(S);
    const back = hit(A, FOE, 0);
    [back[8], back[9]] = ['3', `${hex(300)}8000`];
    [splitLine('33|ts|8003|40000001'), gain(3051, FOE, FOE), back].forEach(
      (f, s) => t.add(splitLine([...f].join('|')), S + s * 1000),
    );
    const { [A]: attacker, [FOE]: foe } = t.result();
    expect([attacker.scores.damageTaken, foe.scores.damageDealt]).toEqual([
      300, 300,
    ]);
    expect(foe.abilities).toMatchObject([
      {
        id: 3051,
        isStatus: true,
        casts: 1,
        damage: 300,
        on: { [A]: { targets: 1, damage: 300 } },
      },
    ]);
  });
});
