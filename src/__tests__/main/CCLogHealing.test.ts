import HealTracker, { ELIXIR, RECUPERATE } from '../../main/CCLogHealing';

const S = Date.parse('2026-12-12T06:00:00.000Z');
const A = ['10000001', 'Alice Aa'];
const B = ['10000002', 'Bob Bb'];
const C = ['10000003', 'Cara Cc'];
const PET = ['40000020', 'Seraph'];

const hex = (n: number) => n.toString(16).toUpperCase();
const heal = (n: number) => ['4', `${hex(n).padStart(4, '0')}0000`];
/** A heal that goes back to whoever used the action. */
const healBack = (n: number) => ['4', `${hex(n).padStart(4, '0')}8000`];
const dmg = (n: number) => ['750003', `${hex(n).padStart(4, '0')}0000`];

const action = (
  src: string[],
  tgt: string[],
  id: number,
  name: string,
  effects: string[],
) => {
  const f = Array(48).fill('0');
  f[0] = '21';
  [f[2], f[3]] = src;
  f[4] = hex(id);
  f[5] = name;
  [f[6], f[7]] = tgt;
  effects.forEach((e, i) => {
    f[8 + i] = e;
  });
  return f;
};
const gain = (
  status: number,
  name: string,
  src: string[],
  tgt: string[],
  dur = '10.00',
) => ['26', 'ts', hex(status), name, dur, src[0], src[1], tgt[0], tgt[1], '00'];
const lose = (status: number, name: string, src: string[], tgt: string[]) => [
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
];
/** A heal tick on `tgt`; status 0 is the shared tick. */
const tick = (tgt: string[], status: number, amount: number, src = tgt) => {
  const f = Array(20).fill('');
  f[0] = '24';
  [f[2], f[3]] = tgt;
  f[4] = 'HoT';
  f[5] = hex(status);
  f[6] = hex(amount);
  [f[17], f[18]] = src;
  return f;
};
const START = ['33', 'ts', '8003', '40000001'];
const END = ['33', 'ts', '8003', '40000002'];

const tracker = () => {
  const t = new HealTracker(S);
  t.add(START, S);
  return t;
};

describe('HealTracker', () => {
  it('credits a heal to its caster, with Recuperate kept apart', () => {
    const t = tracker();
    t.add(action(A, B, 100, 'Cure II', heal(12000)), S + 1000);
    t.add(action(A, A, RECUPERATE, 'Recuperate', heal(16000)), S + 2000);
    t.add(action(A, A, ELIXIR, 'Standard-issue Elixir', heal(57000)), S + 3000);
    expect(t.healed()[A[1]]).toEqual({
      total: 85000,
      by: {
        'Cure II': 12000,
        Recuperate: 16000,
        'Standard-issue Elixir': 57000,
      },
      recuperate: 73000,
      recuperateNames: ['Recuperate', 'Standard-issue Elixir'],
    });
  });

  it('gives a pet heal to its owner', () => {
    const t = tracker();
    t.add(['03', 'ts', A[0], A[1], '0', '0', '0'], S);
    t.add(['03', 'ts', PET[0], PET[1], '0', '0', A[0]], S);
    t.add(action(PET, B, 200, 'Seraphic Veil', heal(8000)), S + 1000);
    expect(t.healed()[A[1]].by).toEqual({ 'Seraphic Veil': 8000 });
  });

  it('counts a heal that comes back for the attacker', () => {
    const t = tracker();
    t.add(
      action(A, B, 300, 'Chaotic Spring', [...dmg(9000), ...healBack(9000)]),
      S + 1000,
    );
    expect(t.healed()[A[1]].total).toBe(9000);
    expect(t.healed()[B[1]]).toBeUndefined();
  });

  it('counts Sacred Claim for the claimed player', () => {
    const t = tracker();
    t.add(gain(3025, 'Sacred Claim', C, B), S + 500);
    t.add(
      action(A, B, 301, 'Fire', [...dmg(6000), ...healBack(3000)]),
      S + 1000,
    );
    expect(t.healed()[A[1]]).toBeUndefined();
    expect(t.healed()[B[1]].by).toEqual({ 'Sacred Claim': 3000 });
    expect(t.healed()[C[1]]).toBeUndefined();
  });

  it('splits a shared tick between the statuses on the player', () => {
    const t = tracker();
    t.add(gain(2038, 'Temperance', A, B), S + 500);
    t.add(gain(3099, 'Diurnal Benefic', C, B), S + 600);
    t.add(tick(B, 0, 7000), S + 3000);
    expect(t.healed()[A[1]].by).toEqual({ Temperance: 4000 });
    expect(t.healed()[C[1]].by).toEqual({ 'Diurnal Benefic': 3000 });
    t.add(lose(3099, 'Diurnal Benefic', C, B), S + 4000);
    t.add(tick(B, 0, 4000), S + 6000);
    expect(t.healed()[A[1]].total).toBe(8000);
    expect(t.healed()[C[1]].total).toBe(3000);
  });

  it('leaves out the oasis and Sole Survivor', () => {
    const t = tracker();
    t.add(gain(3752, 'Oasal Balm', ['E0000000', ''], B, '30.00'), S + 500);
    t.add(tick(B, 0, 5000), S + 3000);
    t.add(tick(A, 1306, 9675), S + 3000);
    t.add(tick(A, 3111, 6000), S + 3000);
    expect(t.healed()[B[1]]).toBeUndefined();
    expect(t.healed()[A[1]].total).toBe(6000);
  });

  it('stops at the end of the match', () => {
    const t = tracker();
    t.add(action(A, B, 100, 'Cure II', heal(12000)), S + 1000);
    t.add(END, S + 2000);
    t.add(action(A, B, 100, 'Cure II', heal(12000)), S + 3000);
    expect(t.healed()[A[1]].total).toBe(12000);
  });
});
