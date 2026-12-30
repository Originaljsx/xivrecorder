/** @jest-environment jsdom */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { CCReplay, PvpStatsMatch } from '../../main/types';
import CCReplayTab from '../../renderer/components/PvpStats/replay/CCReplayTab';

jest.mock('../../renderer/components/PvpStats/imgui.css', () => ({}), {
  virtual: true,
});
jest.mock(
  '../../renderer/components/PvpStats/replay/Replay2D',
  () => () => null,
);
jest.mock(
  '../../renderer/components/PvpStats/replay/Replay3D',
  () => () => null,
);
jest.mock('../../renderer/components/PvpStats/replay/arenaMap', () => ({
  useArenaMap: () => null,
}));
jest.mock('../../renderer/components/PvpStats/replay/arenaScenery', () => ({
  useArenaScenery: () => null,
  useArenaPicture: () => null,
  useThings: () => new Map(),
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
    electron: { ipcRenderer: { getPvpStatsReplay: async () => replay } },
  });
  render(<CCReplayTab match={match} />);
  const icon = (await screen.findByAltText('Guard')) as HTMLImageElement;
  expect(icon.src).toContain('ui/icon/');
  const cooldown = screen.getByAltText('Guard cooldown');
  expect(cooldown.style.filter).toContain('grayscale');
  // The replay opens 3s before the match, 7s after this Guard.
  expect(cooldown.nextSibling?.textContent).toBe('23');
});
