/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import type { Replay } from 'pvp-log';
import type { Match, MatchTimeline } from 'ccstats/types';
import ReplayTab from 'ccstats/replay/ReplayTab';
import { DEFAULT_VIEW } from 'ccstats/stats/view';

jest.mock('ccstats/api', () => ({ api: { getReplay: async () => replay } }));
jest.mock('ccstats/replay/Replay2D', () => () => null);
jest.mock('ccstats/replay/Replay3D', () => () => null);
jest.mock('ccstats/replay/CrystalGauge', () => () => null);
jest.mock('ccstats/replay/floorPlan', () => ({
  useFloorPlan: () => undefined,
  planFromTerrain: () => undefined,
}));
jest.mock('ccstats/replay/models', () => ({
  useArenaModel: () => ({ value: undefined, isLoading: false }),
  useModels: () => {},
}));

const replay = {
  v: 1,
  zone: 1138,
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
      pos: [0, 0, 0, 1, 0],
      vit: [0, 60000, 60000, 10000],
      tgt: [],
    },
  ],
  events: [{ t: 0, k: 's', s: 0, id: 3054, n: 'Guard', g: 0, d: 60 }],
} as unknown as Replay;

const match = {
  id: 'm',
  matchStart: 1_010_000,
  matchEnd: 1_050_000,
  localTeam: 'Astra',
  teams: {
    Astra: {
      progress: 0,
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
    Umbra: { progress: 0, players: [] },
  },
} as unknown as Match;

test('shows the icons in the player list', async () => {
  render(
    <ReplayTab
      match={match}
      timeline={undefined}
      log={undefined}
      view={DEFAULT_VIEW}
      changeView={() => {}}
      video={undefined}
      onShowVideo={() => {}}
      paused
    />,
  );
  // Opens 3s before the match, 7s after this Guard.
  const cooldown = await screen.findByText('23');
  const icon = cooldown.parentElement?.querySelector('img');
  expect(icon?.src).toContain('icons/');
  expect(icon?.style.filter).toContain('brightness');
});

test('lists the events under the players and jumps to the one clicked', async () => {
  const timeline = {
    kills: [
      {
        timestamp: 1_030_000,
        victim: 'Alice Aa',
        victimWorld: 'World',
        killer: 'Bob Bb',
      },
    ],
    limitBreaks: [],
    mapEvents: [],
    teamProgress: {},
    teamMidProgress: {},
    crystalPosition: [],
    actions: {},
  } as unknown as MatchTimeline;
  render(
    <ReplayTab
      match={{ ...match, id: 'feed' }}
      timeline={timeline}
      log={undefined}
      view={DEFAULT_VIEW}
      changeView={() => {}}
      video={undefined}
      onShowVideo={() => {}}
      paused
    />,
  );
  const knockout = await screen.findByText('knocked out');
  const row = knockout.closest('[title]');
  expect(row?.textContent).toContain('Bob B.');
  expect(row?.textContent).toContain('Alice A.');
  expect(row?.className).toContain('opacity-50');
  fireEvent.click(knockout);
  expect(row?.className).not.toContain('opacity-50');
  expect(screen.getByText('0:20 / 0:43')).toBeTruthy();
});
