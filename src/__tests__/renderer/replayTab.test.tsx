/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react';
import type { CCReplay, PvpStatsMatch, PvpStatsTimeline } from 'main/types';
import ReplayTab from 'renderer/replay/ReplayTab';
import { DEFAULT_VIEW } from 'renderer/stats/view';

jest.mock('renderer/stats/imgui.css', () => ({}));
jest.mock('renderer/replay/Replay2D', () => () => null);
jest.mock('renderer/replay/Replay3D', () => () => null);
jest.mock('renderer/replay/CrystalGauge', () => () => null);
jest.mock('renderer/replay/floorPlan', () => ({
  useFloorPlan: () => undefined,
  planFromTerrain: () => undefined,
}));
jest.mock('renderer/replay/models', () => ({
  useArenaModel: () => ({ value: undefined, isLoading: false }),
  useModels: () => {},
}));

const replay = {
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
      pos: [0, 0, 0, 1, 0],
      vit: [0, 60000, 60000, 10000],
      tgt: [],
    },
  ],
  events: [{ t: 0, k: 's', s: 0, id: 3054, n: 'Guard', g: 0, d: 60 }],
} as unknown as CCReplay;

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
} as unknown as PvpStatsMatch;

beforeEach(() => {
  Object.assign(window, {
    electron: {
      getSettings: () => ({}),
      on: () => () => {},
      invoke: async (name: string) => (name === 'getReplay' ? replay : {}),
    },
  });
});

test('shows the icons in the player list', async () => {
  render(
    <ReplayTab
      match={match}
      timeline={undefined}
      log={undefined}
      view={DEFAULT_VIEW}
      changeView={() => {}}
      onShowVideo={() => {}}
      paused
    />,
  );
  const icon = (await screen.findByAltText('Guard')) as HTMLImageElement;
  expect(icon.src).toContain('ui/icon/');
  const cooldown = screen.getByAltText('Guard cooldown');
  expect(cooldown.style.filter).toContain('grayscale');
  // The replay opens 3s before the match, 7s after this Guard.
  expect(cooldown.nextSibling?.textContent).toBe('23');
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
  } as unknown as PvpStatsTimeline;
  render(
    <ReplayTab
      match={{ ...match, id: 'feed' }}
      timeline={timeline}
      log={undefined}
      view={DEFAULT_VIEW}
      changeView={() => {}}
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
  expect(screen.getByText('0:20 / 0:40')).toBeTruthy();
});
