import { pointAt, type LogMatch, type Replay } from 'pvp-log';
import { buildMatch, withoutGuesses } from 'ccstats/data/build';

const ME = '10000001';
const matchWith = (percents: number[], rest: Partial<LogMatch> = {}) => {
  const pos = percents.flatMap((p, i) => {
    const { x, y } = pointAt('CloudNine', p);
    return [i * 1000, x, y, 0, 0];
  });
  const crystal = { id: '4', name: '', kind: 'crystal', pos, vit: [], tgt: [] };
  const replay = { t0: 0, start: 0, actors: [crystal] } as unknown as Replay;
  return buildMatch({
    arena: 'CloudNine',
    start: 0,
    end: 400_000,
    localPlayer: ME,
    players: [{ id: ME, name: 'Alice Aa', team: 'Umbra' }],
    stats: {},
    replay,
    ...rest,
  } as unknown as LogMatch);
};

test('what the player got says who won, not the crystal', () => {
  expect(matchWith([], { won: true }).winner).toBe('Umbra');
  expect(matchWith([], { won: false }).winner).toBe('Astra');
  const close = matchWith([0, 40, -39.8], { won: true });
  expect(close.winner).toBe('Umbra');
  expect(close.teams.Umbra?.progress).toBeCloseTo(40);
});

test('without that, whoever got furthest won', () => {
  expect(matchWith([0, 40, -30]).winner).toBe('Astra');
  expect(matchWith([0, 50, 0, -50.1, 50]).winner).toBe('Umbra');
  const progress = {
    furthest: { Astra: [{ t: 1, p: 40 }], Umbra: [{ t: 2, p: 40.1 }] },
    checkpoint: { Astra: [], Umbra: [] },
  };
  expect(matchWith([0, 40, -39], { progress }).winner).toBe('Umbra');
});

test('with the same distance, whoever got there first won', () => {
  expect(matchWith([0, 50, 0, -50.02]).winner).toBe('Astra');
  expect(matchWith([0, -50, 0, 50.02]).winner).toBe('Umbra');
  // At the time limit it isn't always like that.
  expect(matchWith([0, 50, 0, -50], { end: 900_000 }).winner).toBe('Unknown');
});

test('there is no winner if the log stops too early to tell', () => {
  // Umbra may have passed right after the last line.
  const [end, close] = [400_000, [0, 40, -38, -39.5]];
  expect(matchWith(close).winner).toBe('Astra');
  const late = { start: -300_000, end: 3500 };
  expect(matchWith(close, late).winner).toBe('Unknown');
  expect(matchWith([0, 40, -30, -31], late).winner).toBe('Astra');
  // Players left.
  expect(matchWith([0, 40], { end: 200_000 }).winner).toBe('Unknown');
  expect(matchWith([0, 40, 100], { end: 200_000 }).winner).toBe('Astra');
  expect(matchWith([], { end, goal: 'Umbra' }).winner).toBe('Umbra');
});

test('nothing is made up if the log does not have the crystal', () => {
  const { winner, teams } = matchWith([]);
  expect(winner).toBe('Unknown');
  expect(teams.Astra).not.toHaveProperty('progress');
  expect(teams.Umbra?.players[0]).not.toHaveProperty('timeOnCrystal');
});

test('leaves out what older versions worked out', () => {
  const old = { ...matchWith([0, 40, -30]), readBy: 5 };
  expect(withoutGuesses(old)).toMatchObject({
    winner: 'Unknown',
    teams: { Astra: { progress: undefined } },
  });
  expect(withoutGuesses({ ...old, estimated: false }).winner).toBe('Astra');
});

test('the results screen says who won, also without the local player', () => {
  const rank = { tier: 0, riser: 0, stars: 0, credit: 0 };
  const player = { name: 'Alice Aa', world: 63, job: 19, team: 1 };
  const winnerOf = (
    name: string | undefined,
    result: number,
    progress: [number, number],
  ) => {
    const players = [{ id: ME, name: name ?? '', team: 'Umbra' }];
    const log = { arena: 'CloudNine', start: 0, end: 300_000, stats: {} };
    const results = { seen: 0, duration: 300, before: rank, after: rank };
    return buildMatch(
      {
        ...log,
        localPlayer: name && ME,
        players,
        replay: null,
      } as unknown as LogMatch,
      { ...results, result, progress, players: [player] } as never,
    ).winner;
  };
  expect(winnerOf('Alice Aa', 1, [500, 500])).toBe('Umbra');
  expect(winnerOf('Alice Aa', 2, [500, 500])).toBe('Astra');
  // Watched by someone else, or the log doesn't say who is playing.
  expect(winnerOf('Bob Bb', 1, [500, 500])).toBe('Astra');
  expect(winnerOf(undefined, 1, [300, 500])).toBe('Umbra');
  expect(winnerOf(undefined, 1, [500, 500])).toBe('Unknown');
});
