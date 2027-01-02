import { mergeMatches, withPluginCrystal } from 'ccstats/data/plugin';
import type {
  Match,
  MatchPlayer,
  MatchTimeline,
  Replay,
  TeamName,
} from 'ccstats/types';
import type { RendererVideo } from 'main/types';
import { withMatch } from 'renderer/videos';
import { VideoCategory } from 'types/VideoCategory';

const START = Date.parse('2027-01-01T20:00:00Z');

const player = (name: string, team: TeamName, kills: number): MatchPlayer => ({
  name,
  world: 'World',
  job: 'BRD',
  jobId: 23,
  team,
  kills,
  deaths: 0,
  assists: 0,
  damageDealt: 0,
  damageTaken: 0,
  hpRestored: 0,
  timeOnCrystal: 0,
});

const team = (name: TeamName, kills: number) => {
  const players = ['A', 'B', 'C'].map((p) => player(name + p, name, kills));
  return { ...players[0], progress: 50, players };
};

const match = (changes: Partial<Match> = {}, kills = 1): Match => ({
  id: 'log',
  arena: 'Palaistra',
  matchType: 'Ranked',
  territoryId: 1032,
  dutyStart: START - 60_000,
  matchStart: START,
  matchEnd: START + 200_000,
  duration: 200,
  winner: 'Astra',
  localTeam: 'Umbra',
  estimated: true,
  teams: { Astra: team('Astra', kills), Umbra: team('Umbra', kills) },
  ...changes,
});

/** The plugin uses the clock of the PC. */
const fromPlugin = (changes: Partial<Match> = {}) =>
  match(
    {
      id: 'plugin',
      timelineId: 't',
      matchStart: START + 8_000,
      duration: 201,
      estimated: undefined,
      ...changes,
    },
    5,
  );

test('a match that both saw is one match, with the exact scores', () => {
  const merged = mergeMatches([match()], [fromPlugin()]);
  expect(merged).toHaveLength(1);
  expect(merged[0]).toMatchObject({
    id: 'log',
    matchStart: START,
    matchEnd: START + 201_000,
    estimated: false,
    plugin: { timelineId: 't', ahead: -8_000 },
  });
  expect(merged[0].teams.Astra?.players[0].kills).toBe(5);
});

test('different matches stay apart', () => {
  const others = [
    fromPlugin({ matchStart: START + 400_000 }),
    fromPlugin({ arena: 'CloudNine' }),
    fromPlugin({ duration: 120 }),
    fromPlugin({
      teams: {
        Astra: { ...team('Umbra', 1), players: [player('X', 'Astra', 1)] },
      },
    }),
  ];
  for (const other of others) {
    const merged = mergeMatches([match()], [other]);
    expect(merged).toHaveLength(2);
    expect(merged.find((m) => m.id === 'plugin')?.plugin?.isAlone).toBe(true);
  }
});

test('the same match twice in the plugin is not lost', () => {
  const again = fromPlugin({ id: 'again', matchStart: START + 9_000 });
  expect(mergeMatches([match()], [fromPlugin(), again])).toHaveLength(2);
});

const video = {
  videoName: 'v',
  category: VideoCategory.CrystallineConflict,
  start: START + 20_000,
  zoneID: 1032,
  result: true,
  combatants: [{ _name: 'AstraA' }, { _name: 'Stranger', _teamId: 2 }],
} as RendererVideo;

test('a recording gets the result and teams of its match', () => {
  const found = withMatch(video, [
    match({ matchStart: START - 99_000 }),
    match(),
  ]);
  expect(found.pvpStats?.matchStart).toBe(START);
  expect(found.result).toBe(false);
  expect(found.combatants.map((c) => c._teamId)).toEqual([1, 2]);
});

test('a recording without a match stays as it is', () => {
  const late = match({ matchStart: START + 300_000 });
  expect(withMatch(video, [late, match({ territoryId: 1033 })])).toBe(video);
  // Saved with the recording by an older version.
  const old = { ...video, pvpStats: fromPlugin() };
  expect(withMatch(old, [late]).pvpStats?.id).toBe('plugin');
  expect(withMatch(old, [match()]).pvpStats?.id).toBe('plugin');
});

test('the replay shows the crystal from the plugin if the log has none', () => {
  const crystal = { id: '4', name: '', kind: 'crystal', vit: [], tgt: [] };
  const replay = {
    zone: 1034,
    t0: 1000,
    start: 500,
    actors: [{ ...crystal, pos: [] }],
  } as unknown as Replay;
  const match = { matchStart: 1500 } as unknown as Match;
  const timeline = {
    crystalPosition: [{ t: 21_500, p: 5 }],
  } as unknown as MatchTimeline;
  const posOf = (from: Replay) =>
    withPluginCrystal(from, match, timeline, () => 2).actors[0]?.pos;
  expect(posOf(replay)).toEqual([20_500, 6, 0, 2, 0]);
  const known = {
    ...replay,
    actors: [{ ...crystal, pos: [0, 0, 0, 0, 0] }],
  } as unknown as Replay;
  expect(posOf(known)).toEqual([0, 0, 0, 0, 0]);
});
