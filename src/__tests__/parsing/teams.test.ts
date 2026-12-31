import {
  crystalProgress,
  findTeams,
  teamAt,
  type Point,
} from '../../parsing/teams';

describe('teams', () => {
  describe('findTeams', () => {
    // From the Cloud Nine fixture.
    const positions = new Map<string, Point>([
      ['1032524C', { x: 92.33, y: -88.18 }],
      ['103199CA', { x: 89.15, y: -88.81 }],
      ['1035B305', { x: 89.35, y: -86.88 }],
      ['10315A70', { x: 88.34, y: -90.48 }],
      ['100E5E50', { x: 86.06, y: -92.22 }],
      ['10075825', { x: -87.67, y: 91.82 }],
      ['100F8629', { x: -90.85, y: 91.18 }],
      ['1033B03E', { x: -90.65, y: 93.12 }],
      ['102DC29B', { x: -94.8, y: 89.22 }],
      ['1006AE64', { x: -91.66, y: 89.52 }],
    ]);

    it('splits players into the local team (1) and the enemy team (2)', () => {
      const teams = findTeams(positions, '1032524C');
      expect(teams).toBeDefined();
      const ids = teams!.byId;
      expect(ids.get('1032524C')).toBe(1);
      expect(ids.get('103199CA')).toBe(1);
      expect(ids.get('100E5E50')).toBe(1);
      expect(ids.get('10075825')).toBe(2);
      expect(ids.get('1006AE64')).toBe(2);
      expect([...ids.values()].filter((t) => t === 1).length).toBe(5);
      expect([...ids.values()].filter((t) => t === 2).length).toBe(5);
    });

    it('is relative to the local player', () => {
      const teams = findTeams(positions, '10075825');
      expect(teams!.byId.get('10075825')).toBe(1);
      expect(teams!.byId.get('1032524C')).toBe(2);
      expect(teams!.ours.x).toBeLessThan(0);
      expect(teams!.theirs.x).toBeGreaterThan(0);
    });

    it('handles a north-south lane (Palaistra style)', () => {
      const ns = new Map<string, Point>([
        ['10000001', { x: 1, y: 100 }],
        ['10000002', { x: -2, y: 98 }],
        ['10000003', { x: 0, y: -101 }],
        ['10000004', { x: 3, y: -99 }],
      ]);
      const teams = findTeams(ns, '10000001');
      expect(teams!.byId.get('10000002')).toBe(1);
      expect(teams!.byId.get('10000003')).toBe(2);
      expect(teams!.byId.get('10000004')).toBe(2);
    });

    it('returns undefined without a local player position', () => {
      expect(findTeams(positions, undefined)).toBeUndefined();
      expect(findTeams(positions, 'DEADBEEF')).toBeUndefined();
    });

    it('assigns late arrivals to the nearest cluster', () => {
      const teams = findTeams(positions, '1032524C')!;
      expect(teamAt({ x: 80, y: -80 }, teams)).toBe(1);
      expect(teamAt({ x: -80, y: 80 }, teams)).toBe(2);
    });
  });

  describe('crystalProgress', () => {
    const teams = {
      byId: new Map<string, 1 | 2>(),
      ours: { x: 0, y: -100 },
      theirs: { x: 0, y: 100 },
    };

    it('is zero at the centre', () => {
      expect(crystalProgress({ x: 0, y: 0 }, teams)).toBeCloseTo(0);
    });

    it('is positive towards the enemy goal', () => {
      expect(crystalProgress({ x: 0, y: 40 }, teams)).toBeCloseTo(40);
    });

    it('is negative towards our goal', () => {
      expect(crystalProgress({ x: 5, y: -60 }, teams)).toBeCloseTo(-60);
    });

    it('ignores movement perpendicular to the lane', () => {
      expect(crystalProgress({ x: 30, y: 0 }, teams)).toBeCloseTo(0);
    });
  });
});
