import { CCReplay, CCReplayEvent, PvpStatsMatch } from '../../main/types';
import {
  assignKits,
  buildKits,
  buildModel,
  arenaTimerAt,
  castBy,
  kitCooldown,
  markerHeading,
  markerPosition,
  buildTerrain,
  firstEventAt,
  heatWaveAt,
  heightAt,
  hoverSpots,
  limitGaugeAt,
  matchClock,
  newActorState,
  onSpot,
  guardCooldownAt,
  playerIconsAt,
  signIconsAt,
  sampleActor,
  sampleIndex,
  samplePosition,
  spansAt,
  limitModel,
  lastUseIcon,
  limitUsesAt,
} from '../../renderer/components/PvpStats/replay/replayModel';

const replay: CCReplay = {
  v: 1,
  zone: 1138,
  zoneName: 'the Red Sands',
  t0: 1_000_000,
  length: 60_000,
  start: 10_000,
  end: 50_000,
  actors: [
    {
      id: '10000001',
      name: 'Alice Aa',
      kind: 'player',
      job: 23,
      // Walks east, stands still for 10s, steps north, then respawns.
      pos: [
        0,
        0,
        0,
        1,
        0,
        1000,
        10,
        0,
        1,
        0,
        11_000,
        10,
        -4,
        3,
        Math.PI,
        12_000,
        90,
        0,
        9,
        0,
      ],
      vit: [
        0, 60000, 60000, 10000, 5000, 0, 60000, 2500, 12_000, 60000, 60000,
        10000,
      ],
      tgt: [2000, 1, 4000, -1],
    },
    {
      id: '10000002',
      name: 'Bob Bb',
      kind: 'player',
      pos: [0, 50, 50, 2, 0],
      vit: [0, 55000, 55000, 10000],
      tgt: [],
    },
    {
      id: '40000001',
      name: 'Tactical Crystal',
      kind: 'crystal',
      pos: [0, 0, 0, 1.5, 0],
      vit: [],
      tgt: [],
    },
  ],
  events: [
    { t: 1000, k: 's', s: 0, id: 3054, n: 'Guard', g: 0, d: 4 },
    { t: 2000, k: 'c', s: 1, id: 100, n: 'Fall Malefic', g: 0, d: 1.5 },
    { t: 2500, k: 'x', s: 1 },
    { t: 3000, k: 'r', s: 0, id: 3054 },
    { t: 3500, k: 's', s: 0, id: 9, n: 'Sprint', g: 0, d: 10 },
    { t: 4000, k: 'a', s: 1, id: 101, n: 'Hit', g: [[0, 9000, 1]] },
    { t: 5000, k: 'd', s: 0, g: 1 },
  ],
};

const match = {
  id: 'm',
  matchStart: 1_008_000,
  winner: 'Astra',
  localPlayer: 'Alice Aa World',
  localTeam: 'Astra',
  teams: {
    Astra: {
      progress: 100,
      players: [
        {
          name: 'Alice Aa',
          world: 'World',
          job: 'BRD',
          jobId: 23,
          team: 'Astra',
        },
      ],
    },
    Umbra: {
      progress: 50,
      players: [
        {
          name: 'Bob Bb',
          world: 'World',
          job: 'AST',
          jobId: 33,
          team: 'Umbra',
        },
      ],
    },
  },
} as unknown as PvpStatsMatch;

test('finds samples by time', () => {
  const track = [0, 1, 10, 2, 20, 3];
  expect(sampleIndex(track, 2, -1)).toBe(-1);
  expect(sampleIndex(track, 2, 0)).toBe(0);
  expect(sampleIndex(track, 2, 15)).toBe(1);
  expect(sampleIndex(track, 2, 99)).toBe(2);
  expect(firstEventAt([{ t: 1 }, { t: 5 }, { t: 5 }, { t: 9 }], 5)).toBe(1);
});

test('interpolates movement but not standing still or respawns', () => {
  const a = replay.actors[0];
  const p = { x: 0, y: 0, z: 0, h: 0 };
  samplePosition(a, 500, p);
  expect(p.x).toBeCloseTo(5);
  // Stood still for most of the gap.
  samplePosition(a, 6000, p);
  expect([p.x, p.y]).toEqual([10, 0]);
  samplePosition(a, 10_650, p);
  expect(p.y).toBeCloseTo(-2);
  expect(p.z).toBeCloseTo(2);
  expect(p.h).toBeCloseTo(Math.PI / 2);
  // 80y in 1s is a respawn.
  samplePosition(a, 11_900, p);
  expect(p.x).toBe(10);
  samplePosition(a, 12_000, p);
  expect(p.x).toBe(90);
  // Before the first sample.
  expect(samplePosition(a, -50, p)).toBe(true);
  expect(p.x).toBe(0);
});

test('samples vitals, death and target', () => {
  const a = replay.actors[0];
  const s = newActorState();
  sampleActor(a, 3000, s);
  expect([s.hp, s.mp, s.dead, s.target]).toEqual([60000, 10000, false, 1]);
  sampleActor(a, 6000, s);
  expect([s.hp, s.mp, s.dead, s.target]).toEqual([0, 2500, true, -1]);
  expect(s.shield).toBe(0);
  sampleActor({ ...a, shield: [2000, 25, 4000, 0] }, 3000, s);
  expect(s.shield).toBe(25);
  sampleActor(a, 12_500, s);
  expect(s.dead).toBe(false);
});

test('samples players who left as gone until they are back', () => {
  const a = { ...replay.actors[0], away: [2000, 3000, 7000] };
  const s = newActorState();
  const at = (t: number) => {
    sampleActor(a, t, s);
    return [s.left, s.dead];
  };
  expect(at(1900)).toEqual([false, false]);
  expect(at(2000)).toEqual([true, true]);
  expect(at(3000)).toEqual([false, false]);
  expect(at(12_500)).toEqual([true, true]);
});

test('builds teams, spans and the clock offset', () => {
  const m = buildModel(replay, match);
  expect(m.players).toEqual([0, 1]);
  expect(m.crystal).toBe(2);
  expect(m.actors[0]).toMatchObject({
    job: 'BRD',
    team: 'Astra',
    isLocal: true,
  });
  expect(m.actors[1]).toMatchObject({
    job: 'AST',
    team: 'Umbra',
    isLocal: false,
  });
  expect(m.actors[0].color).not.toBe(m.actors[1].color);
  // The log's clock is 2s ahead.
  expect(m.clockOffset).toBe(2000);

  // Guard was removed early, Sprint ended on death.
  expect(spansAt(m.statuses[0], 2000).map((s) => s.name)).toEqual(['Guard']);
  expect(spansAt(m.statuses[0], 3200)).toEqual([]);
  expect(spansAt(m.statuses[0], 4500).map((s) => s.name)).toEqual(['Sprint']);
  expect(spansAt(m.statuses[0], 5500)).toEqual([]);
  // Cancelled after 0.5s.
  expect(spansAt(m.casts[1], 2400)).toHaveLength(1);
  expect(spansAt(m.casts[1], 2600)).toEqual([]);
  expect(m.deaths).toHaveLength(1);
  expect(m.actions).toHaveLength(1);

  expect(matchClock(m, 10_000)).toBe('0:00');
  expect(matchClock(m, 75_500)).toBe('1:05');
  expect(matchClock(m, 7_000)).toBe('-0:03');
});

test('falls back to log job ids without a PvpStats match', () => {
  const m = buildModel(replay);
  expect(m.actors[0].job).toBe('BRD');
  expect(m.actors[0].team).toBeUndefined();
  expect(m.clockOffset).toBe(0);
});

test('learns ground height from where players stood', () => {
  const t = buildTerrain(replay);
  expect(heightAt(t, 0, 0)).toBeCloseTo(1, 0);
  expect(heightAt(t, 90, 0)).toBeGreaterThan(5);
  // Unvisited cells use the height nearby.
  expect(heightAt(t, 100, 10)).toBeGreaterThan(4);
  expect(t.visited.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(4);
});

describe('medicine kits', () => {
  const pick = (t: number, x: number, y: number, name = 'Alice Aa') => ({
    t,
    x,
    y,
    name,
    color: '#fff',
  });

  it('puts pickups at one spot on the same kit once it is back', () => {
    const kits = buildKits([pick(40_000, 10, 10), pick(75_000, 11, 10)]);
    expect(kits).toHaveLength(1);
    expect(kits[0].pickups.map((p) => p.t)).toEqual([40_000, 75_000]);
  });

  it('takes a second pickup during the cooldown as another kit', () => {
    const kits = buildKits([pick(40_000, 10, 10), pick(42_000, 11, 10)]);
    expect(kits).toHaveLength(2);
  });

  it('keeps kits that are far apart separate', () => {
    expect(
      buildKits([pick(40_000, 10, 10), pick(90_000, 30, 10)]),
    ).toHaveLength(2);
  });

  it('counts down 30s after a pickup and is up otherwise', () => {
    const [kit] = buildKits([pick(40_000, 10, 10)]);
    expect(kitCooldown(kit, 39_000)).toBe(0);
    expect(kitCooldown(kit, 40_000)).toBe(30);
    expect(kitCooldown(kit, 55_000)).toBe(15);
    expect(kitCooldown(kit, 70_000)).toBe(0);
  });

  it('places pickups from the plugin on the replay clock, on the nearest kit', () => {
    // Red Sands
    const m = buildModel(replay, undefined, [
      { timestamp: 1_040_000, player: 'Alice Aa', x: 2, z: 47 },
      { timestamp: 1_075_000, player: 'Alice Aa', x: -3, z: 52 },
    ]);
    expect(m.kits).toHaveLength(4);
    expect(m.kits?.map((k) => k.pickups.map((p) => p.t))).toEqual([
      [],
      [],
      [40_000, 75_000],
      [],
    ]);
    expect(m.kits?.[2]).toMatchObject({ x: 0, y: 50 });
    expect(buildModel(replay).kits).toBeUndefined();
  });

  it('never adds a kit for a known arena, however far the pickups spread', () => {
    const kits = buildKits(
      [pick(40_000, 4, 46), pick(75_000, -5, 55), pick(110_000, 8, 50)],
      1138,
    );
    expect(kits).toHaveLength(4);
    expect(kits[2].pickups).toHaveLength(3);
  });

  it('leaves out a pickup far from every kit', () => {
    const kits = assignKits([[0, 0]], [pick(40_000, 40, 0)]);
    expect(kits).toEqual([{ x: 0, y: 0, pickups: [] }]);
  });

  it('sends a pickup to a neighbour in reach when the nearest is still away', () => {
    const kits = assignKits(
      [
        [0, 0],
        [20, 0],
      ],
      [pick(40_000, 8, 0), pick(45_000, 9, 0)],
    );
    expect(kits.map((k) => k.pickups.length)).toEqual([1, 1]);
  });

  it('draws no kits for a custom match where nobody took one', () => {
    const custom: PvpStatsMatch = { ...match, matchType: 'Custom' };
    expect(buildModel(replay, custom, []).kits).toEqual([]);
  });
});

describe('limit gauge', () => {
  it('puts the gauge on the replay clock, and leaves out who has none', () => {
    const m = buildModel(replay, undefined, undefined, undefined, {
      'Alice Aa': [1_010_000, 0, 1_013_000, 50, 1_016_000, 100, 1_018_000, 0],
    });
    const at = (t: number) => limitGaugeAt(m, 0, t);
    expect([9_000, 10_000, 14_000, 16_000, 19_000].map(at)).toEqual([
      undefined,
      0,
      0.5,
      1,
      0,
    ]);
    expect(limitGaugeAt(m, 1, 14_000)).toBeUndefined();
    expect(limitGaugeAt(buildModel(replay), 0, 14_000)).toBeUndefined();
  });
});

describe('arena markers', () => {
  it('puts markers and heat waves from the plugin on the replay clock', () => {
    const m = buildModel(replay, undefined, undefined, {
      markers: [
        {
          kind: 'Bomb',
          id: 0,
          start: 1_020_000,
          end: 1_029_000,
          x: 15,
          z: -20,
        },
        {
          kind: 'Tornado',
          id: 0,
          start: 1_030_000,
          end: 1_060_000,
          x: 0,
          z: 17,
          path: [1_030_000, 0, 17, 1_031_000, 2, 17],
        },
        // Older data has no action for casts. Bomb casts are skipped, the rest
        // are named after the caster.
        {
          kind: 'Cast',
          id: 0,
          start: 1_024_000,
          end: 1_027_000,
          x: 15,
          z: -20,
        },
        {
          kind: 'Sabotender',
          id: 0,
          start: 1_000_000,
          end: 1_060_000,
          x: -4,
          z: 41,
          path: [1_000_000, -4, 41, 1_039_000, 52, 8],
        },
        { kind: 'Cast', id: 0, start: 1_040_000, end: 1_044_700, x: 52, z: 8 },
      ],
      events: [
        { timestamp: 1_045_000, kind: 'HeatWave', players: [], value: 0 },
        { timestamp: 1_046_000, kind: 'Antlion', players: [], value: 0 },
      ],
    });
    expect(m.markers?.map((x) => [x.kind, x.start, x.label])).toEqual([
      ['Bomb', 20_000, undefined],
      ['Tornado', 30_000, undefined],
      ['Cast', 40_000, '100,000 Needles'],
    ]);
    expect(m.markers?.[1].path).toEqual([30_000, 0, 17, 31_000, 2, 17]);
    expect(m.heatWaves).toEqual([45_000]);
    expect(m.creatures).toEqual([
      { kind: 'Sabotender', x: 52, y: 8, start: 40_000, end: 44_700 },
    ]);
  });

  const at = { id: 0, x: -52, z: -8 };
  const pit = (kind: string, arrives: number) => ({
    kind,
    id: 0,
    start: 1_000_000,
    end: 1_300_000,
    x: -4,
    z: 40,
    path: [1_000_000, -4, 40, arrives, -52, -8],
  });

  it('is not fooled by a creature still in the sandpit', () => {
    const cast = { ...at, kind: 'Cast', start: 1_100_000, end: 1_104_700 };
    const lingering = [
      pit('Acutender', 1_099_000),
      pit('Sabotender', 1_050_000),
    ];
    const old = buildModel(replay, undefined, undefined, {
      markers: [...lingering, cast],
    });
    expect(old.markers?.map((x) => x.label)).toEqual(['Therapeutic Needles']);
    const known = buildModel(replay, undefined, undefined, {
      markers: [...lingering, { ...cast, id: 35752 }, { ...cast, id: 28725 }],
    });
    expect(known.markers?.map((x) => [x.label, x.by, x.radius])).toEqual([
      ['100,000 Needles', 'Sabotender', 22],
    ]);
  });

  it('shows the antlion only for Devour', () => {
    const m = buildModel(replay, undefined, undefined, {
      markers: [
        { ...at, kind: 'Cast', id: 35751, start: 1_100_000, end: 1_106_700 },
        { ...at, kind: 'Cast', id: 35754, start: 1_100_000, end: 1_104_700 },
      ],
    });
    expect(m.creatures).toEqual([
      { kind: 'Antlion', x: -52, y: -8, start: 104_700, end: 106_700 },
    ]);
  });

  it('counts down a turbulence and drops an orb once it is taken', () => {
    const at0 = { id: 0, x: 0, z: 0, end: 1_125_000 };
    const m = buildModel(replay, undefined, undefined, {
      markers: [
        { ...at0, kind: 'Feather', start: 1_100_000 },
        { ...at0, kind: 'Feather', start: 1_100_200 },
        { ...at0, kind: 'SwiftOrb', start: 1_126_000, end: 1_133_100 },
      ],
    });
    expect(m.winds).toEqual([100_000]);
    expect(arenaTimerAt(m, 99_000)).toBeUndefined();
    expect(arenaTimerAt(m, 108_500)?.text).toBe('Launch 12s');
    expect(arenaTimerAt(m, 121_000)?.text).toBe('Tornadoes 35s');
    expect(arenaTimerAt(m, 156_000)).toBeUndefined();
    expect(m.markers?.[2].end).toBe(130_000);
  });

  it('finds the heat wave from its healing circles', () => {
    const circle = (s: number) => ({
      ...at,
      kind: 'GeyserCircle',
      start: 1_000_000 + s * 1000,
      end: 1_003_000 + s * 1000,
    });
    const m = buildModel(replay, undefined, undefined, {
      markers: [circle(12), circle(10), circle(45), circle(120)],
    });
    expect(m.heatWaves).toEqual([10_000, 120_000]);
    expect(heatWaveAt(m, 49_999)).toBe(10_000);
    expect(heatWaveAt(m, 50_000)).toBeUndefined();
  });

  it('knows who took a pile of gold', () => {
    const gold = { ...at, kind: 'Gold', start: 1_020_000, end: 1_033_100 };
    const m = buildModel(replay, undefined, undefined, {
      markers: [{ ...gold, player: 'Alice Aa' }, gold],
    });
    expect(m.markers?.map((x) => [x.end, x.holder?.name])).toEqual([
      [30_000, 'Alice Aa'],
      [30_000, undefined],
    ]);
  });

  it('says what is under the mouse', () => {
    const m = buildModel(
      replay,
      undefined,
      [{ t: 1_045_000, name: 'Alice Aa', x: 5, y: 5 }] as never,
      {
        markers: [
          { ...at, kind: 'Bomb', start: 1_020_000, end: 1_032_000 },
          { ...at, kind: 'TrickFloor', start: 1_020_000, end: 1_050_000 },
        ],
      },
    );
    const texts = (t: number, arena = true, kits = true) =>
      hoverSpots(m, t, { arena, kits }).map((s) => s.text.split(':')[0]);
    expect(texts(21_000, true, false)).toEqual(['Bomb core', 'Trick floor']);
    // Already flipped.
    expect(texts(31_000, true, false)).toEqual(['Trick floor']);
    expect(texts(21_000, false, false)).toEqual([]);
    const mat = hoverSpots(m, 31_000, { arena: true, kits: false })[0];
    expect(onSpot(mat, 4.9, -4.9, 0)).toBe(true);
    expect(onSpot(mat, 5.1, 0, 0)).toBe(false);
  });

  it('faces the way it last moved', () => {
    const m = {
      kind: 'Yojimbo',
      id: 1,
      start: 0,
      end: 9000,
      x: 0,
      y: 0,
      path: [0, 0, 0, 1000, 4, 0, 2000, 4, 0],
    };
    expect(markerHeading(m, 0)).toBe(0);
    expect(markerHeading(m, 500)).toBeCloseTo(Math.PI / 2);
    expect(markerHeading(m, 5000)).toBeCloseTo(Math.PI / 2);
  });

  it('moves along a path, and jumps a teleport or a long wait', () => {
    const base = { kind: 'Yojimbo', id: 0, start: 0, end: 99_000, x: 2, y: 55 };
    const walk = { ...base, path: [0, 0, 0, 1000, 4, 0] };
    expect(markerPosition(walk, 500)).toEqual([2, 0]);
    expect(markerPosition(walk, 5000)).toEqual([4, 0]);
    const jump = { ...base, path: [0, 2, 55, 1000, 7, 3] };
    expect(markerPosition(jump, 500)).toEqual([2, 55]);
    const wait = { ...base, path: [0, 2, 55, 60_000, 4, 55] };
    expect(markerPosition(wait, 30_000)).toEqual([2, 55]);
    expect(markerPosition({ ...base }, 500)).toEqual([2, 55]);
  });

  it("tells the antlion's two casts apart by their length", () => {
    expect(castBy('Antlion', 4700)?.name).toBe('Landslip');
    expect(castBy('Antlion', 6700)?.name).toBe('Devour');
    expect(castBy('Yojimbo', 2700)?.name).toBe('Tsujigiri');
  });
});

const shown = { statuses: true, arena: true };
const secondsLeft = (
  m: ReturnType<typeof buildModel>,
  name: string,
  t: number,
) => playerIconsAt(m, 0, t, shown).find((i) => i.name === name)?.left;

describe('Buff and crowd control icons', () => {
  const on = (t: number, id: number, d: number) =>
    ({ t, k: 's', s: 0, id, n: '', d, g: -1 }) as const;
  const off = (t: number, id: number) => ({ t, k: 'r', s: 0, id }) as const;
  const load = (...events: object[]) =>
    buildModel({ ...replay, events } as CCReplay);
  const icons = (m: ReturnType<typeof buildModel>, t: number) =>
    playerIconsAt(m, 0, t, shown).map((i) => [i.name, i.left]);

  it('count down, and go away when removed', () => {
    const m = load(on(12_000, 1343, 2.96), off(13_900, 1343));
    expect(icons(m, 12_000)).toEqual([['Stun', 3]]);
    expect(icons(m, 13_899)).toEqual([['Stun', 2]]);
    expect(icons(m, 13_900)).toEqual([]);
    expect(
      playerIconsAt(m, 0, 12_000, { statuses: false, arena: true }),
    ).toEqual([]);
  });

  it('show what raises damage only when turned on', () => {
    const river = (t: number, c: number) => ({ ...on(t, 3105, 14.96), c });
    const m = load(
      river(12_000, 3),
      on(12_000, 3085, 2),
      on(12_000, 3202, 4),
      river(17_000, 2),
      river(22_000, 1),
      off(27_000, 3105),
    );
    const amps = (t: number, statuses: boolean) =>
      playerIconsAt(m, 0, t, { statuses, arena: true, amps: true }).map((i) => [
        i.icon,
        i.left,
      ]);
    expect(icons(m, 12_000)).toEqual([['Miracle of Nature', 2]]);
    expect(amps(12_000, true)).toEqual([
      [214979, 2],
      [214954, 4],
      [218329, 15],
    ]);
    expect(amps(12_000, false)).toEqual(amps(12_000, true));
    expect([17_000, 22_000, 27_000].map((t) => amps(t, false))).toEqual([
      [[218328, 10]],
      [[218327, 5]],
      [],
    ]);
  });

  it('count down 30s for Guard, reset by a knockout', () => {
    const m = load(
      on(12_000, 3054, 4),
      off(13_000, 3054),
      on(42_000, 3054, 4),
      { t: 50_000, k: 'd', s: 0, g: 1 },
      on(60_000, 3054, 4),
    );
    expect(
      [11_999, 12_000, 41_900, 42_000, 49_999, 50_000, 60_000, 90_000].map(
        (t) => guardCooldownAt(m, 0, t),
      ),
    ).toEqual([0, 30, 1, 30, 22, 0, 30, 0]);
  });

  it('stay for the whole of a countdown that starts late', () => {
    const m = load(on(12_000, 1240, 4), off(16_700, 1240));
    expect([12_000, 12_700, 13_800, 16_699].map((t) => icons(m, t))).toEqual([
      [['Chiten', 4]],
      [['Chiten', 4]],
      [['Chiten', 3]],
      [['Chiten', 1]],
    ]);
    expect(icons(m, 16_700)).toEqual([]);
  });

  it("show Warden's Grace instead of the Paean once it's set off", () => {
    const m = load(
      on(12_000, 3143, 9.96),
      on(13_000, 2178, 5),
      off(13_012, 3143),
    );
    expect(icons(m, 12_999)).toEqual([["The Warden's Paean", 9]]);
    expect(icons(m, 13_005)).toEqual([["Warden's Grace", 5]]);
  });

  it('show both Mesotes and Lype on a sage in the circle of the other', () => {
    const m = load(
      on(12_000, 3119, 5),
      on(13_000, 3120, 5),
      off(17_000, 3119),
      off(18_000, 3120),
    );
    expect(icons(m, 12_500)).toEqual([['Mesotes', 5]]);
    expect(icons(m, 13_500)).toEqual([
      ['Mesotes', 4],
      ['Lype', 5],
    ]);
    expect(icons(m, 17_500)).toEqual([['Lype', 1]]);
  });

  it('do not come back after a knockout', () => {
    const m = load(
      on(12_000, 1344, 3),
      { t: 12_500, k: 'd', s: 0, g: -1 },
      off(12_600, 1344),
    );
    expect(icons(m, 12_550)).toEqual([]);
  });
});

describe('Mini from the onmyoji', () => {
  it('lasts 15s, or until a knockout', () => {
    const gaze = (t: number) =>
      ({ t, k: 's', s: 0, id: 3518, n: 'Mini', d: 15, g: -1 }) as const;
    const m = buildModel({
      ...replay,
      events: [gaze(12_000), gaze(30_000), { t: 34_000, k: 'd', s: 0, g: -1 }],
    } as CCReplay);
    const on = [11_999, 12_000, 26_999, 27_000, 30_000, 33_999, 34_000];
    expect(on.map((t) => secondsLeft(m, 'Mini', t))).toEqual([
      undefined,
      15,
      1,
      undefined,
      15,
      11,
      undefined,
    ]);
  });
});

describe('Blackfeather Boost', () => {
  it('lasts 30s, or until a knockout', () => {
    const boost = (t: number) =>
      ({ t, k: 's', s: 0, id: 2995, n: '', d: 30, g: -1 }) as const;
    const m = buildModel({
      ...replay,
      events: [boost(5_000), boost(36_000), { t: 38_000, k: 'd', s: 0, g: -1 }],
    } as CCReplay);
    const on = [4_999, 5_000, 34_999, 35_000, 36_000, 37_999, 38_000];
    expect(on.map((t) => secondsLeft(m, 'Blackfeather Boost', t))).toEqual([
      undefined,
      30,
      1,
      undefined,
      30,
      28,
      undefined,
    ]);
  });
});

describe('Orb buffs', () => {
  const on = (t: number, id: number, d: number) =>
    ({ t, k: 's', s: 0, id, n: '', d, g: -1 }) as const;
  const icons = (events: object[], t: number) =>
    playerIconsAt(
      buildModel({ ...replay, events } as CCReplay),
      0,
      t,
      shown,
    ).map((i) => [i.name, i.icon, i.left]);

  it('shows Swift Sprint for 5s', () => {
    const events = [on(5_000, 4385, 5)];
    expect(icons(events, 6_000)).toEqual([['Swift Sprint', 214980, 4]]);
    expect(icons(events, 10_000)).toEqual([]);
  });

  it('adds a stack of Hardcore for each orb', () => {
    const events = [
      on(5_000, 2994, 30),
      on(10_000, 2994, 30),
      // Logged again without another orb.
      on(20_000, 2994, 20),
      on(25_000, 2994, 30),
      { t: 30_000, k: 'r', s: 0, id: 2994 },
      on(31_000, 2994, 30),
    ];
    const at = (t: number) => icons(events, t)[0]?.slice(1);
    expect([5_000, 10_000, 20_000, 25_000, 30_000, 31_000].map(at)).toEqual([
      [217670, 30],
      [217671, 30],
      [217671, 20],
      [217672, 30],
      undefined,
      [217670, 30],
    ]);
  });
});

describe('Standard-issue Elixir', () => {
  it('is on from the start of the cast until it is cancelled or done', () => {
    const cast = (t: number, id = 29055) =>
      ({ t, k: 'c', s: 0, id, n: '', g: 0, d: 4.5 }) as const;
    const m = buildModel({
      ...replay,
      events: [
        cast(12_000),
        { t: 13_000, k: 'x', s: 0 },
        cast(20_000),
        cast(30_000, 1),
      ],
    } as CCReplay);
    const on = [11_999, 12_000, 12_999, 13_000, 20_000, 24_499, 24_500, 31_000];
    expect(on.map((t) => secondsLeft(m, 'Standard-issue Elixir', t))).toEqual([
      undefined,
      5,
      4,
      undefined,
      5,
      1,
      undefined,
      undefined,
    ]);
  });
});

describe('limit break animations', () => {
  // Logged again when it hits.
  const use = (t: number, id: number): CCReplay['events'] =>
    [t, t + 2140].map((at) => ({ t: at, k: 'a', s: 1, id, n: '', g: [] }));
  const events = [
    ...use(10_000, 29432),
    ...use(40_000, 29497),
    ...use(44_000, 29498),
    // The second hit of Sky Shatter has no animation.
    ...use(45_200, 29499),
  ];
  const model = buildModel({ ...replay, events });

  test('play once for each use', () => {
    expect(model.limitUses.map((u) => [u.model, u.start])).toEqual([
      ['contradance', 10_000],
      ['skyhigh', 40_000],
      ['skyshatter', 44_000],
    ]);
  });

  const at = (t: number, id: number, more: CCReplay['events'] = []) => {
    const hit = use(10_000, id).map((e) => ({ ...e, g: [[2, 0, 0]] }));
    const m = buildModel({
      ...replay,
      events: [...(hit as CCReplay['events']), ...more],
    });
    return limitUsesAt(m, t, {}).map((u) => [u.use.model, u.use.target]);
  };

  test('play on the player or their target', () => {
    expect(at(11_000, 29255)).toEqual([['celestialriver', 1]]);
    expect(at(11_000, 29415)).toEqual([['marksmansspite', 2]]);
  });

  test('Terminal Trigger ends Relentless Rush', () => {
    const trigger = use(12_000, 29131);
    expect(at(12_500, 29130)).toEqual([['relentlessrush', 1]]);
    expect(at(12_500, 29130, trigger)).toEqual([['terminaltrigger', 1]]);
  });

  test('Megaflare is where Demi-Bahamut was placed', () => {
    const spot = { t: 10_000, k: 'p', s: 1, id: 29673, x: 3, y: 4 } as const;
    const m = buildModel({
      ...replay,
      events: [...use(10_000, 29673), spot],
    });
    const shown = limitUsesAt(m, 11_500, {});
    expect(shown.map((u) => u.use.model)).toEqual(['bahamut', 'megaflare']);
    expect(shown[1]).toMatchObject({ x: 3, y: 4, range: { radius: 15 } });
  });

  test('are hidden with LBs off, and a knockout ends the dance', () => {
    const at = (t: number, options = {}, m = model) =>
      limitUsesAt(m, t, options).map((u) => [u.use.model, Boolean(u.range)]);
    expect(at(11_000)).toEqual([['contradance', true]]);
    expect(at(12_500)).toEqual([['contradance', false]]);
    expect(at(13_600)).toEqual([]);
    expect(at(11_000, { lbs: false })).toEqual([]);
    const death = { t: 11_500, k: 'd', s: 0, g: 1 } as const;
    const ended = buildModel({ ...replay, events: [...events, death] });
    expect(at(11_400, {}, ended)).toEqual([['contradance', true]]);
    expect(at(12_000, {}, ended)).toEqual([]);
  });
});

describe('limit break circles', () => {
  /** Logged twice: animation, then the circle. */
  const put = (t: number, id: number, x: number, y: number, after = 900) =>
    [t - after, t].map((at) => ({ t: at, k: 'p', s: 1, id, x, y }) as const);
  const status = (t: number, s: number, id: number) =>
    ({ t, k: 's', s, id, n: '', g: s, d: 16 }) as const;
  const circles = (events: CCReplay['events']) =>
    buildModel({ ...replay, events }).limitCircles.map(
      ({ name, radius, x, y, start, end }) => [name, radius, x, y, start, end],
    );

  test('the Mesotes of both teams have the same model', () => {
    const by = (s: number, t: number) =>
      put(t, 29266, 5, 6).map((e) => ({ ...e, s }));
    const events = [...by(0, 20_000), ...by(1, 40_000)];
    const { limitCircles } = buildModel({ ...replay, events }, match);
    expect(limitCircles.map(limitModel)).toEqual(['mesotesfx', 'mesotesfx']);
  });

  test("Salted Earth has the model of the caster's team", () => {
    const by = (s: number, t: number) =>
      put(t, 29094, 5, 6).map((e) => ({ ...e, s }));
    const events = [...by(0, 20_000), ...by(1, 40_000)];
    const { limitCircles } = buildModel({ ...replay, events }, match);
    expect(limitCircles.map(limitModel)).toEqual(['saltbluefx', 'saltredfx']);
  });

  test('moving Mesotes ends the first circle and keeps its time', () => {
    expect(
      circles([...put(20_000, 29266, 5, 6), ...put(26_000, 29267, 9, 1)]),
    ).toEqual([
      ['Mesotes', 5, 5, 6, 20_000, 26_000],
      ['Mesotes', 5, 9, 1, 26_000, 35_100],
    ]);
  });

  test('Chocobastion is where it was put, not where its user is', () => {
    expect(circles(put(20_000, 39215, 48, 51, 2140))).toEqual([
      ['Chocobastion', 8, 48, 51, 20_000, 35_100],
    ]);
  });

  test('limit breaks and abilities can be hidden separately', () => {
    const m = buildModel({
      ...replay,
      events: [...put(20_000, 39215, 48, 51), ...put(20_000, 29237, 48, 51)],
    });
    const texts = (lbs: boolean, abilities: boolean) =>
      hoverSpots(m, 21_000, { arena: true, kits: false, lbs, abilities }).map(
        (s) => s.text.split(':')[0],
      );
    expect(texts(true, false)).toEqual(['Chocobastion']);
    expect(texts(false, true)).toEqual(['Seraph']);
    expect(texts(false, false)).toEqual([]);
  });

  test('Seraph stays for 20s from the cast, or until her scholar is out', () => {
    const cast = [
      { ...status(18_850, 1, 3095), d: 20 },
      ...put(20_000, 29237, 48, 51, 1150),
    ] as CCReplay['events'];
    expect(circles(cast)).toEqual([['Seraph', 15, 48, 51, 20_000, 38_850]]);
    expect(circles([...cast, { t: 24_000, k: 'r', s: 1, id: 3095 }])).toEqual([
      ['Seraph', 15, 48, 51, 20_000, 24_000],
    ]);
  });

  test('Bishop goes with the status of the machinist', () => {
    const cast = put(20_000, 29412, 48, 51, 620);
    expect(circles(cast)).toEqual([['Bishop', 5, 48, 51, 20_000, 29_450]]);
    expect(
      circles([
        { ...status(19_380, 1, 3155), d: 10 },
        ...cast,
        { t: 24_000, k: 'r', s: 1, id: 3155 },
      ]),
    ).toEqual([['Bishop', 5, 48, 51, 20_000, 24_000]]);
  });

  test('Doton and Salted Earth last 10s, or until a knockout', () => {
    const doton = put(20_000, 29514, 48, 51, 1280);
    expect(circles(doton)).toEqual([['Doton', 5, 48, 51, 20_000, 30_100]]);
    expect(
      circles([
        ...doton,
        { ...status(20_090, 1, 3187), d: 10 },
        { t: 24_000, k: 'r', s: 1, id: 3187 },
      ]),
    ).toEqual([['Doton', 5, 48, 51, 20_000, 24_000]]);
    expect(circles(put(20_000, 29094, 48, 51, 400))).toEqual([
      ['Salted Earth', 5, 48, 51, 20_000, 30_100],
    ]);
  });

  test('there is no circle if the status is gone before it takes effect', () => {
    expect(
      circles([
        { ...status(19_380, 1, 3155), d: 10 },
        { t: 19_800, k: 'r', s: 1, id: 3155 },
        ...put(20_000, 29412, 48, 51, 620),
      ]),
    ).toEqual([]);
  });

  test('a smaller circle is on top of a bigger one', () => {
    expect(
      circles([
        ...put(20_000, 29266, 5, 6),
        ...put(22_000, 29237, 5, 6, 1150),
      ]).map(([name]) => name),
    ).toEqual(['Seraph', 'Mesotes']);
  });

  test('Chocobastion stays though its status is given twice', () => {
    expect(
      circles([
        status(17_860, 1, 4116),
        status(20_000, 1, 4116),
        ...put(20_000, 39215, 48, 51, 2140),
      ]),
    ).toEqual([['Chocobastion', 8, 48, 51, 20_000, 35_100]]);
  });

  test('there is no circle if it never took effect', () => {
    expect(circles(put(20_000, 29266, 5, 6).slice(0, 1))).toEqual([]);
  });

  test('a circle goes with the status of whoever used it', () => {
    expect(
      circles([
        ...put(20_000, 29266, 5, 6),
        status(20_100, 1, 3118),
        { t: 24_000, k: 'r', s: 1, id: 3118 },
        { t: 26_000, k: 'd', s: 1, g: 0 },
      ]),
    ).toEqual([['Mesotes', 5, 5, 6, 20_000, 24_000]]);
  });

  test('moving Mesotes as it runs out does nothing', () => {
    const lost = { t: 35_050, k: 'r', s: 1, id: 3118 } as const;
    expect(
      circles([
        ...put(20_000, 29266, 5, 6),
        status(20_100, 1, 3118),
        put(35_500, 29267, 9, 1)[0],
        lost,
        put(35_500, 29267, 9, 1)[1],
      ]),
    ).toEqual([['Mesotes', 5, 5, 6, 20_000, 35_050]]);
    // Still up, even though the log is missing the first position.
    expect(
      circles([status(20_100, 1, 3118), ...put(26_000, 29267, 9, 1), lost]),
    ).toEqual([['Mesotes', 5, 9, 1, 26_000, 35_050]]);
  });

  test('a knockout right after moving Mesotes ends it too', () => {
    expect(
      circles([
        ...put(20_000, 29266, 5, 6),
        status(20_100, 1, 3118),
        ...put(26_000, 29267, 9, 1),
        { t: 26_230, k: 'r', s: 1, id: 3118 },
      ]),
    ).toEqual([
      ['Mesotes', 5, 5, 6, 20_000, 26_000],
      ['Mesotes', 5, 9, 1, 26_000, 26_230],
    ]);
  });
});

test('a target mark is on one player at a time', () => {
  const mark = (t: number, s: number, id: number, on = true) =>
    ({ t, k: 'm', s, id, on }) as const;
  const model = buildModel({
    ...replay,
    events: [
      mark(1000, 0, 0),
      mark(3000, 1, 0),
      { t: 4000, k: 'd', s: 1, g: 0 },
      mark(5000, 1, 5),
      mark(6000, 1, 0, false),
      mark(7000, 1, 40),
    ],
  });
  const at = (t: number) => [0, 1].map((i) => signIconsAt(model, i, t));
  expect([2000, 4500, 5500, 8000].map(at)).toEqual([
    [[61201], []],
    [[], [61201]],
    [[], [61201, 61211]],
    [[], [61211]],
  ]);
});

test('shows the last action a player pressed', () => {
  const act = (t: number, s: number, id: number, u?: true): CCReplayEvent => ({
    t,
    k: 'a',
    s,
    id,
    n: '',
    g: [],
    u,
  });
  const model = buildModel({
    ...replay,
    events: [
      act(1000, 0, 29056, true),
      act(2000, 0, 29400, true),
      // Lands after the next one is pressed.
      act(2100, 0, 29056),
      act(3000, 0, 29706, true),
      act(4000, 1, 29056, true),
    ],
  });
  // Pneuma's second hit has no icon of its own.
  const icons = new Map([
    [29056, 9112],
    [29400, 9628],
    [29706, 405],
  ]);
  const at = (t: number, i = 0) =>
    lastUseIcon(model, i, t, (id) => icons.get(id));
  expect([500, 1000, 2500, 3500].map((t) => at(t))).toEqual([
    undefined,
    9112,
    9628,
    9628,
  ]);
  expect(at(3500, 1)).toBeUndefined();
});
