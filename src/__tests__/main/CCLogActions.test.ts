import { splitLine } from 'parsing/logLine';
import { KeyActionKind } from '../../main/types';
import ActionTracker, {
  splitAmplification,
  splitMitigation,
} from '../../main/CCLogActions';
import ShieldTracker from '../../main/CCLogShields';

const S = Date.parse('2026-12-12T06:00:00.000Z');
const A = ['10000001', 'Alice Aa'];
const B = ['10000002', 'Bob Bb'];
const C = ['10000003', 'Cara Cc'];
const PET = ['40000020', 'Seraph'];

const hex = (n: number) => n.toString(16).toUpperCase();
/** Only for amounts under 65536. */
const dmg = (n: number) => ['750003', `${hex(n).padStart(4, '0')}0000`];
const applies = (status: number) => [
  '100E',
  `${hex(status).padStart(4, '0')}0000`,
];
const DRAW = ['20', '0'];

const action = (
  src: string[],
  tgt: string[],
  id: number,
  effects: string[],
  seq = '1',
) => {
  const f = Array(48).fill('0');
  f[0] = '21';
  [f[2], f[3]] = src;
  f[4] = hex(id);
  f[5] = `Action ${id}`;
  [f[6], f[7]] = tgt;
  effects.forEach((e, i) => {
    f[8 + i] = e;
  });
  f[25] = '60000';
  f[44] = seq;
  return splitLine(f.join('|'));
};
const gain = (
  status: number,
  name: string,
  src: string[],
  tgt: string[],
  stacks = 0,
  dur = '10.00',
) =>
  splitLine(
    [
      '26',
      'ts',
      hex(status),
      name,
      dur,
      src[0],
      src[1],
      tgt[0],
      tgt[1],
      hex(stacks).padStart(2, '0'),
    ].join('|'),
  );
const lose = (status: number, name: string, src: string[], tgt: string[]) =>
  splitLine(
    [
      '30',
      'ts',
      hex(status),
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

const tracker = () => {
  const t = new ActionTracker(S);
  t.add(START, S);
  return t;
};

describe('splitMitigation', () => {
  const sum = (l: { amount: number }[]) => l.reduce((s, x) => s + x.amount, 0);
  const on = (src: string, stacks = 0) => ({ src, stacks });

  it('scales a guarded hit back up', () => {
    const r = splitMitigation(80, 'a', 'b', [[3054, on('b')]]);
    expect(sum(r)).toBeCloseTo(7920);
    expect(r[0].src).toBe('b');
  });

  it('leaves Guard out when the hit ignored it', () => {
    expect(splitMitigation(5000, 'a', 'b', [[3054, on('b')]])).toEqual([]);
  });

  it('multiplies reductions and shares by weight', () => {
    // Phalanx 33% and Protect 10%: 10000 -> 6030
    const r = splitMitigation(6030, 'a', 'b', [
      [3210, on('p')],
      [1415, on('w')],
    ]);
    expect(sum(r)).toBeCloseTo(3970);
    expect(r[0].amount).toBeGreaterThan(r[1].amount);
  });

  it('applies Horrid Roar only against the dragoon', () => {
    expect(
      sum(splitMitigation(4000, 'a', 'drg', [], [[3179, on('drg')]])),
    ).toBeCloseTo(4000);
    expect(splitMitigation(4000, 'a', 'b', [], [[3179, on('drg')]])).toEqual(
      [],
    );
  });

  it('reads Celestial Tide by stacks', () => {
    expect(
      sum(splitMitigation(7000, 'a', 'b', [], [[3106, on('ast', 3)]])),
    ).toBeCloseTo(3000);
  });
});

describe('ActionTracker mitigation', () => {
  it('credits a status to whoever applied it', () => {
    const t = tracker();
    t.add(gain(3210, 'Phalanx', A, B), S + 1000);
    t.add(action(C, B, 29100, dmg(6700)), S + 2000);
    expect(t.mitigated()).toEqual({
      'Alice Aa': {
        total: 3300,
        by: { Phalanx: 3300 },
        guard: 0,
        guardNames: [],
      },
    });
  });

  it('stops once the status is gone', () => {
    const t = tracker();
    t.add(gain(1240, 'Chiten', B, B), S + 1000);
    t.add(lose(1240, 'Chiten', B, B), S + 2000);
    t.add(action(C, B, 29100, dmg(6700)), S + 3000);
    expect(t.mitigated()).toEqual({});
  });

  it('does not count before the gates open or after the match', () => {
    const t = new ActionTracker(S);
    t.add(gain(1240, 'Chiten', B, B), S - 5000);
    t.add(action(C, B, 29100, dmg(6700)), S - 4000);
    t.add(START, S);
    t.add(action(C, B, 29100, dmg(6700)), S + 1000);
    t.add(END, S + 2000);
    t.add(action(C, B, 29100, dmg(6700)), S + 3000);
    expect(t.mitigated()['Bob Bb'].total).toBe(3300);
  });

  it('counts damage a barrier soaked', () => {
    const t = tracker();
    const shields = new ShieldTracker(S);
    shields.onAbsorbed = (o, hp, at) => t.absorbed(o, hp, at);
    t.add(gain(4320, 'Forte', B, B), S + 1000);
    // 4000 absorbed while Forte halves damage.
    shields.onAbsorbed(B[0], 4000, S + 1500);
    t.add(action(C, B, 29100, dmg(1000)), S + 2000);
    expect(t.mitigated()['Bob Bb']).toEqual({
      total: 5000,
      by: { Forte: 5000 },
      guard: 0,
      guardNames: [],
    });
  });

  it('keeps what Guard prevented apart', () => {
    const t = tracker();
    t.add(gain(3054, 'Guard', B, B), S + 1000);
    t.add(gain(4320, 'Forte', B, B), S + 1000);
    // 99% and 50%: 19,900 prevented, mostly by Guard.
    t.add(action(C, B, 29100, dmg(100)), S + 2000);
    const m = t.mitigated()['Bob Bb'];
    expect(m.total).toBe(19900);
    expect(m.guard).toBe(m.by.Guard);
    expect(m.guard + m.by.Forte).toBe(19900);
    expect(m.guardNames).toEqual(['Guard']);
  });

  it('values a hit Mesotes nullified at what the action usually does', () => {
    const t = tracker();
    t.add(gain(3119, 'Mesotes', A, B), S + 1000);
    // Phlegma III, nullified. Typically 10,000.
    t.add(action(C, B, 29259, ['750103', '0']), S + 2000);
    // Fully absorbed, not nullified.
    t.add(action(C, B, 29259, ['750003', '0']), S + 2500);
    expect(t.mitigated()['Alice Aa']).toMatchObject({
      total: 10000,
      by: { Mesotes: 10000 },
      guard: 0,
    });
  });

  it('counts hits Hallowed Ground nullified, also inside Mesotes', () => {
    const t = tracker();
    t.add(gain(3119, 'Mesotes', A, B), S + 500);
    t.add(gain(1302, 'Hallowed Ground', B, B), S + 1000);
    t.add(action(C, B, 29259, ['750103', '0']), S + 2000);
    const m = t.mitigated();
    expect(m['Bob Bb'].by).toEqual({ 'Hallowed Ground': 10000 });
    expect(m['Alice Aa']).toBeUndefined();
  });

  it('falls back on what an unlisted action did earlier in the match', () => {
    const t = tracker();
    t.add(action(C, B, 99999, dmg(4000)), S + 500);
    t.add(action(C, B, 99999, dmg(6000)), S + 800);
    t.add(gain(3119, 'Mesotes', A, B), S + 1000);
    t.add(action(C, B, 99999, ['750103', '0']), S + 2000);
    expect(t.mitigated()['Alice Aa'].total).toBe(5000);
  });

  it('does not count a nullified hit once Mesotes is gone', () => {
    const t = tracker();
    t.add(gain(3119, 'Mesotes', A, B), S + 1000);
    t.add(lose(3119, 'Mesotes', A, B), S + 1500);
    t.add(action(C, B, 29259, ['750103', '0']), S + 2000);
    expect(t.mitigated()).toEqual({});
  });

  it("ignores the owner's debuffs for a pet's hit", () => {
    const t = tracker();
    t.add(
      splitLine(
        ['03', 'ts', PET[0], PET[1], '0', '0', A[0].slice(2)].join('|'),
      ),
      S + 100,
    );
    t.add(gain(4333, 'Lethargy', B, A), S + 1000);
    t.add(action(PET, B, 29100, dmg(6700)), S + 2000);
    expect(t.mitigated()).toEqual({});
  });
});

describe('ActionTracker timeline', () => {
  const events = (t: ActionTracker) => {
    const { names, ev } = t.actions();
    return ev.map((e) => ({
      action: e[1],
      kind: e[2],
      actor: names[e[3]],
      status: e[4],
      targets: e.slice(5).map((i) => names[i]),
    }));
  };

  it('lists a defensive with the ally it went on', () => {
    const t = tracker();
    t.add(action(A, B, 41443, applies(4295)), S + 1000);
    expect(events(t)).toEqual([
      {
        action: 41443,
        kind: KeyActionKind.Defensive,
        actor: 'Alice Aa',
        status: 0,
        targets: ['Bob Bb'],
      },
    ]);
  });

  it('lists Doton once, though it is seen used and again landing', () => {
    const t = tracker();
    t.add(action(A, A, 29514, []), S + 1000);
    t.add(action(A, A, 29514, applies(4304)), S + 2300);
    t.add(action(A, B, 29508, applies(3189)), S + 9000);
    expect(events(t).map((e) => [e.action, e.kind, e.targets])).toEqual([
      [29514, KeyActionKind.Defensive, []],
      [29508, KeyActionKind.Defensive, ['Bob Bb']],
    ]);
  });

  it('shows the Dance Partner for Fan Dance, not the enemies it hits', () => {
    const t = tracker();
    t.add(gain(2052, 'Fan Dance', A, C, 0, '6.00'), S + 1000);
    t.add(action(A, B, 29428, []), S + 1000);
    t.add(gain(2052, 'Fan Dance', A, A, 0, '6.00'), S + 1000);
    t.add(action(A, B, 29428, dmg(6000)), S + 1500);
    // Nobody in range the second time.
    t.add(action(A, B, 29428, dmg(6000)), S + 20000);
    expect(events(t).map((e) => e.targets)).toEqual([['Cara Cc'], []]);
  });

  it('lists amplifications with the allies who got them', () => {
    const t = tracker();
    t.add(action(A, A, 29236, []), S + 1000);
    t.add(action(A, B, 29236, applies(3093)), S + 1500);
    t.add(action(A, C, 29236, applies(3093)), S + 1500);
    // Bob is hit, Cara is the Dance Partner.
    t.add(action(A, B, 29420, dmg(12000)), S + 5000);
    t.add(gain(2022, 'Saber Dance', A, A), S + 5400);
    t.add(gain(2022, 'Saber Dance', A, C), S + 5400);
    // Star Prism on an enemy, then on allies.
    t.add(action(A, B, 39216, dmg(16000)), S + 9000);
    t.add(action(A, C, 39217, applies(4119)), S + 10200);
    expect(
      events(t).map((e) => [e.action, e.kind, e.status, e.targets]),
    ).toEqual([
      [29236, KeyActionKind.Amplification, 3093, ['Bob Bb', 'Cara Cc']],
      [29420, KeyActionKind.Amplification, 2022, ['Cara Cc']],
      [39216, KeyActionKind.Amplification, 4119, ['Cara Cc']],
    ]);
  });

  it('finds crowd control by the status it lands', () => {
    const t = tracker();
    // Unlisted action that stuns two players.
    t.add(action(A, B, 29999, [...dmg(8000), ...applies(1343)]), S + 1000);
    t.add(action(A, C, 29999, [...dmg(8000), ...applies(1343)]), S + 1010);
    const [e, ...rest] = events(t);
    expect(rest).toEqual([]);
    expect(e.kind).toBe(KeyActionKind.CrowdControl);
    expect(e.status).toBe(1343);
    expect(e.targets).toEqual(['Bob Bb', 'Cara Cc']);
  });

  it('treats a draw-in as crowd control even with only Heavy', () => {
    const t = tracker();
    t.add(action(A, B, 29081, [...DRAW, ...applies(1344)]), S + 1000);
    expect(events(t)[0].kind).toBe(KeyActionKind.CrowdControl);
  });

  it('files bind and heavy separately', () => {
    const t = tracker();
    t.add(action(A, B, 29998, applies(1345)), S + 1000);
    expect(events(t)[0].kind).toBe(KeyActionKind.Hinder);
  });

  it('skips actions that landed nothing, and limit breaks', () => {
    const t = tracker();
    t.add(action(A, B, 29997, dmg(8000)), S + 1000);
    t.add(action(A, B, 29083, applies(3021)), S + 2000);
    expect(events(t)).toEqual([]);
  });

  it('keeps separate uses apart', () => {
    const t = tracker();
    t.add(action(A, A, 29054, []), S + 1000);
    t.add(action(A, A, 29054, []), S + 31_000);
    expect(events(t).map((e) => e.kind)).toEqual([
      KeyActionKind.Guard,
      KeyActionKind.Guard,
    ]);
  });

  /** On use (0.6s lock) or on hit. */
  const crack = (
    src: string[],
    tgt: string[],
    id: number,
    landing: boolean,
  ) => {
    const f = action(src, tgt, id, []);
    f[52] = landing ? '0.288' : '0.600';
    return splitLine(f.join('|'));
  };
  const cracks = (t: ActionTracker) =>
    events(t).filter((e) => e.kind === KeyActionKind.GuardCrack);

  it('lists a Guard halved by Chain Stratagem', () => {
    const t = tracker();
    t.add(gain(3054, 'Guard', B, B), S + 1000);
    t.add(crack(A, B, 29716, false), S + 2000);
    t.add(crack(A, B, 29716, true), S + 2300);
    t.add(lose(3054, 'Guard', B, B), S + 2300);
    t.add(gain(3673, 'Guard', B, B), S + 2300);
    expect(cracks(t)).toEqual([
      {
        action: 29716,
        kind: KeyActionKind.GuardCrack,
        actor: 'Alice Aa',
        status: 3673,
        targets: ['Bob Bb'],
      },
    ]);
  });

  it('gives the crack to the one that landed, not one used just after', () => {
    const t = tracker();
    t.add(crack(A, B, 41430, false), S + 2000);
    t.add(crack(A, B, 41430, true), S + 2500);
    t.add(crack(C, B, 29716, false), S + 2500);
    t.add(gain(3673, 'Guard', B, B), S + 2500);
    expect(cracks(t).map((e) => [e.action, e.actor])).toEqual([
      [41430, 'Alice Aa'],
    ]);
  });

  it('lists a vulnerability with everyone it landed on', () => {
    const t = tracker();
    t.add(action(A, B, 41430, [...dmg(8000), ...applies(4283)]), S + 1000);
    t.add(action(A, C, 41430, [...dmg(8000), ...applies(4283)]), S + 1000);
    expect(events(t)).toEqual([
      {
        action: 41430,
        kind: KeyActionKind.Vulnerability,
        actor: 'Alice Aa',
        status: 4283,
        targets: ['Bob Bb', 'Cara Cc'],
      },
    ]);
  });

  it('keeps crowd control first when an action also lands a vulnerability', () => {
    const t = tracker();
    t.add(action(A, B, 29996, applies(3113)), S + 1000);
    t.add(action(A, C, 29996, [...applies(3113), ...applies(1343)]), S + 1010);
    const [e, ...rest] = events(t);
    expect(rest).toEqual([]);
    expect(e.kind).toBe(KeyActionKind.CrowdControl);
    expect(e.status).toBe(1343);
    expect(e.targets).toEqual(['Bob Bb', 'Cara Cc']);
  });

  it('lists nothing when neither action hit the Guard', () => {
    const t = tracker();
    t.add(crack(A, B, 29716, true), S + 1000);
    t.add(gain(3673, 'Guard', B, B), S + 5000);
    t.add(crack(A, C, 29716, true), S + 6000);
    expect(cracks(t)).toEqual([]);
  });
});

describe('splitAmplification', () => {
  const on = (src: string, stacks = 0) => ({ src, stacks });

  it("gives a debuff's bonus to whoever applied it", () => {
    const r = splitAmplification(11000, 'a', [[3113, on('sge')]]);
    expect(r).toHaveLength(1);
    expect(r[0].src).toBe('sge');
    expect(r[0].amount).toBeCloseTo(1000);
  });

  it('leaves out what the attacker did for themselves', () => {
    expect(splitAmplification(11000, 'sge', [[3113, on('sge')]])).toEqual([]);
  });

  it('multiplies several and shares the bonus between them', () => {
    // 10000 x 1.1 (Toxikon) x 1.08 (Embolden on the attacker)
    const r = splitAmplification(
      11880,
      'a',
      [[3113, on('sge')]],
      [[2282, on('rdm')]],
    );
    expect(r.reduce((sum, x) => sum + x.amount, 0)).toBeCloseTo(1880);
    expect(r.find((x) => x.src === 'sge')!.amount).toBeGreaterThan(
      r.find((x) => x.src === 'rdm')!.amount,
    );
  });

  it('counts stacks, and buffs only on the attacker', () => {
    const r = splitAmplification(13000, 'a', [], [[3105, on('ast', 3)]]);
    expect(r[0].amount).toBeCloseTo(3000);
    // On the target, Embolden doesn't amplify.
    expect(splitAmplification(10000, 'a', [[2282, on('rdm')]])).toEqual([]);
  });
});

describe('ActionTracker amplification', () => {
  it("credits other players' bonus damage and not the caster's own", () => {
    const t = tracker();
    t.add(gain(3113, 'Toxikon', A, B, 0, '7.00'), S + 1000);
    t.add(action(C, B, 29100, dmg(6600)), S + 2000);
    t.add(action(A, B, 29101, dmg(6600)), S + 3000);
    expect(t.amplified()).toEqual({
      'Alice Aa': { total: 600, by: { Toxikon: 600 } },
    });
  });

  it('credits a buff on an ally', () => {
    const t = tracker();
    t.add(gain(3139, 'Frontline March', A, C, 0, '5.00'), S + 1000);
    t.add(action(C, B, 29100, dmg(10500)), S + 2000);
    expect(t.amplified()['Alice Aa']).toEqual({
      total: 500,
      by: { 'Frontline March': 500 },
    });
  });
});
