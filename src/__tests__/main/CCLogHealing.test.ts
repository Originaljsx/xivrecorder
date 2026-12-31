import { splitLine } from 'parsing/logLine';
import HealTracker, { ELIXIR, RECUPERATE } from '../../main/CCLogHealing';

const S = Date.parse('2026-12-12T06:00:00.000Z');
const A = ['10000001', 'Alice Aa'];
const B = ['10000002', 'Bob Bb'];
const C = ['10000003', 'Cara Cc'];
const PET = ['40000020', 'Seraph'];

const hex = (n: number) => n.toString(16).toUpperCase();
const heal = (n: number) => ['4', `${hex(n).padStart(4, '0')}0000`];
/** Heals the caster instead of the target. */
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
  return splitLine(f.join('|'));
};
const gain = (
  status: number,
  name: string,
  src: string[],
  tgt: string[],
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
      '00',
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
/** Status 0 is the shared tick. */
const tick = (tgt: string[], status: number, amount: number, src = tgt) => {
  const f = Array(20).fill('');
  f[0] = '24';
  [f[2], f[3]] = tgt;
  f[4] = 'HoT';
  f[5] = hex(status);
  f[6] = hex(amount);
  [f[17], f[18]] = src;
  return splitLine(f.join('|'));
};
const START = splitLine(['33', 'ts', '8003', '40000001'].join('|'));
const END = splitLine(['33', 'ts', '8003', '40000002'].join('|'));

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
      effectiveBy: {},
      reducedBy: {},
    });
  });

  it('gives a pet heal to its owner', () => {
    const t = tracker();
    t.add(splitLine(['03', 'ts', A[0], A[1], '0', '0', '0'].join('|')), S);
    t.add(splitLine(['03', 'ts', PET[0], PET[1], '0', '0', A[0]].join('|')), S);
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

  describe('without overheal', () => {
    const at = (f: string[], seq: number, hp: number, maxHp: number) => {
      f[24] = String(hp);
      f[25] = String(maxHp);
      f[34] = String(hp);
      f[35] = String(maxHp);
      f[44] = hex(seq).padStart(8, '0');
      return splitLine(f.join('|'));
    };
    const result = (
      who: string[],
      seq: number,
      hp: number,
      maxHp: number | '' = '',
    ) => {
      const f = Array(20).fill('');
      f[0] = '37';
      [f[2], f[3]] = who;
      f[4] = hex(seq).padStart(8, '0');
      f[5] = String(hp);
      f[6] = String(maxHp);
      return splitLine(f.join('|'));
    };
    const cure = (seq: number, hp: number) =>
      at(action(A, B, 100, 'Cure II', heal(12000)), seq, hp, 60000);

    it('counts only the HP that was missing', () => {
      const t = tracker();
      t.add(cure(1, 55000), S + 1000);
      t.add(result(B, 1, 60000, 60000), S + 1090);
      const a = t.healed()['Alice Aa'];
      expect(a.by).toEqual({ 'Cure II': 12000 });
      expect(a.effectiveBy).toEqual({ 'Cure II': 5000 });
    });

    it('goes by the HP just before the result, not the cast', () => {
      const t = tracker();
      t.add(cure(2, 55000), S + 1000);
      t.add(result(B, 1, 50000), S + 1050);
      t.add(result(B, 2, 60000), S + 1090);
      expect(t.healed()['Alice Aa'].effectiveBy['Cure II']).toBe(10000);
    });

    it('counts in full when it did not reach max HP', () => {
      const t = tracker();
      t.add(cure(1, 55000), S + 1000);
      t.add(result(B, 1, 45000), S + 1090);
      expect(t.healed()['Alice Aa'].effectiveBy['Cure II']).toBe(12000);
    });

    it('is nothing on a full or dead target', () => {
      const t = tracker();
      t.add(cure(1, 60000), S + 1000);
      t.add(cure(2, 0), S + 2000);
      t.add(result(B, 2, 0), S + 2090);
      expect(t.healed()['Alice Aa'].effectiveBy).toEqual({});
    });

    it('lets a heal tick make up for the damage tick beside it', () => {
      const t = tracker();
      t.add(gain(2038, 'Temperance', A, B), S + 1000);
      const hp = (f: string[], v: number) => {
        f[7] = String(v);
        f[8] = '60000';
        return splitLine(f.join('|'));
      };
      t.add(hp(tick(B, 0, 4000), 59000), S + 2000);
      const dot = hp(tick(B, 0, 3000), 60000);
      dot[4] = 'DoT';
      t.add(dot, S + 5000);
      t.add(hp(tick(B, 0, 4000), 60000), S + 5000);
      expect(t.healed()['Alice Aa'].effectiveBy.Temperance).toBe(4000);
    });
  });
  describe('healing reduced', () => {
    const cure = (amount: number) =>
      action(B, B, 29224, 'Cure II', heal(amount));

    it('credits what one reduction took off a heal', () => {
      const t = tracker();
      t.add(gain(3090, 'Biolytic', A, B, '12.00'), S + 1000);
      t.add(cure(10200), S + 2000);
      expect(t.healed()['Alice Aa'].reducedBy).toEqual({ Biolytic: 1800 });
    });

    it('splits two reductions between whoever applied them', () => {
      const t = tracker();
      t.add(gain(3090, 'Biolytic', A, B, '12.00'), S + 1000);
      t.add(gain(1306, 'Sole Survivor', C, B, '12.00'), S + 1000);
      t.add(action(B, B, RECUPERATE, 'Recuperate', heal(11560)), S + 2000);
      const out = t.healed();
      expect(out['Alice Aa'].reducedBy).toEqual({ Biolytic: 2220 });
      expect(out['Cara Cc'].reducedBy).toEqual({ 'Sole Survivor': 2220 });
    });

    it('stops when the reduction wears off or is removed', () => {
      const t = tracker();
      t.add(gain(3090, 'Biolytic', A, B, '12.00'), S + 1000);
      t.add(lose(3090, 'Biolytic', A, B), S + 2000);
      t.add(cure(12000), S + 3000);
      t.add(gain(4111, 'Clawed Muse', A, B, '10.00'), S + 4000);
      t.add(cure(12000), S + 15000);
      expect(t.healed()['Alice Aa']).toBeUndefined();
    });

    it('leaves out heals the reductions do not cut', () => {
      const t = tracker();
      t.add(gain(3090, 'Biolytic', A, B, '12.00'), S + 1000);
      t.add(
        action(B, B, ELIXIR, 'Standard-issue Elixir', heal(61500)),
        S + 2000,
      );
      t.add(action(B, C, 39167, 'Sanguine Feast', healBack(10000)), S + 3000);
      expect(t.healed()['Alice Aa']).toBeUndefined();
    });

    it('keeps the reductions a heal over time was applied under', () => {
      const t = tracker();
      // Debuffed after the HoT was applied, so ticks aren't reduced.
      t.add(gain(2038, 'Temperance', B, B), S + 1000);
      t.add(gain(3090, 'Biolytic', A, B, '12.00'), S + 2000);
      t.add(tick(B, 0, 4000), S + 3000);
      expect(t.healed()['Alice Aa']).toBeUndefined();
      // Applied while debuffed, so ticks stay reduced.
      t.add(gain(2038, 'Temperance', B, B), S + 4000);
      t.add(lose(3090, 'Biolytic', A, B), S + 5000);
      t.add(tick(B, 0, 3400), S + 6000);
      expect(t.healed()['Alice Aa'].reducedBy).toEqual({ Biolytic: 600 });
    });
  });
});
