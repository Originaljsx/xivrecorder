/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import type { CCReplay, PvpStatsMatch } from 'main/types';
import ReplayTab from 'renderer/replay/ReplayTab';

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

test('shows the icons in the player list', async () => {
  Object.assign(window, {
    electron: {
      getSettings: () => ({}),
      on: () => () => {},
      invoke: async (name: string) => (name === 'getReplay' ? replay : {}),
    },
  });
  render(
    <ReplayTab
      match={match}
      timeline={undefined}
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
