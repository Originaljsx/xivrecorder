import { pointAt, type LogMatch, type Replay } from 'pvp-log';
import { buildMatch } from 'ccstats/data/build';

const winner = (seconds: number, percents: number[], isWorkedOut = false) => {
  const pos = [0, ...percents].flatMap((p, i) => {
    const { x, y } = pointAt('CloudNine', p);
    return [i * 1000, x, y, 0, 0];
  });
  const crystal = { id: '4', name: '', kind: 'crystal', pos, vit: [], tgt: [] };
  const replay = {
    t0: 0,
    start: 0,
    actors: [crystal],
    ...(isWorkedOut && { crystalKnown: [0, 1000, 2000] }),
  } as unknown as Replay;
  return buildMatch({
    arena: 'CloudNine',
    start: 0,
    end: seconds * 1000,
    players: [],
    stats: {},
    replay,
  } as unknown as LogMatch).winner;
};

test('the team that is ahead wins', () => {
  expect(winner(300, [40, -30])).toBe('Astra');
  expect(winner(400, [40, -30])).toBe('Astra');
  expect(winner(300, [40, -40])).toBe('Unknown');
});

test('in overtime, the team that just passed the other one wins', () => {
  expect(winner(400, [40, -39.8])).toBe('Umbra');
  expect(winner(400, [40, -37])).toBe('Astra');
  expect(winner(400, [40, -37], true)).toBe('Umbra');
  // Not if it went back after that.
  expect(winner(400, [40, -39.8, 10])).toBe('Astra');
});

test('a team that is still at the checkpoint has not passed anyone', () => {
  expect(winner(400, [54, -50], true)).toBe('Astra');
  expect(winner(400, [54, -52], true)).toBe('Umbra');
});
