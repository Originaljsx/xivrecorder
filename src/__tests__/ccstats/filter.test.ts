import type { Match, MatchPlayer } from 'ccstats/types';

import { DEFAULT_FILTERS, filterMatches } from 'ccstats/stats/filter';
import { changeTags } from 'ccstats/stats/tags';

const player = (name: string, team: 'Astra' | 'Umbra', rankTier?: string) =>
  ({
    name,
    world: 'Siren',
    job: 'PLD',
    jobId: 19,
    team,
    rankTier,
  }) as MatchPlayer;

const match = (changes: Partial<Match>): Match => ({
  id: '1',
  winner: 'Astra',
  localPlayer: 'Alice Aa Siren',
  localTeam: 'Astra',
  matchType: 'Ranked',
  duration: 300.9,
  dutyStart: Date.parse('2026-12-27T05:00:00Z'),
  teams: {
    Astra: { progress: 100, players: [player('Alice Aa', 'Astra', 'Gold')] },
    Umbra: { progress: 50, players: [player('Bob Bb', 'Umbra', 'Crystal')] },
  },
  ...changes,
});

const passes = (
  filters: Partial<typeof DEFAULT_FILTERS>,
  changes: Partial<Match> = {},
) =>
  filterMatches([match(changes)], { ...DEFAULT_FILTERS, ...filters }).length >
  0;

describe('filterMatches', () => {
  it('goes by the highest rank in the match', () => {
    expect(passes({ tierHigh: 'Gold' })).toBe(false);
    expect(passes({ tierLow: 'Ultima', tierHigh: 'Crystal' })).toBe(true);
    expect(passes({ tierHigh: 'Gold' }, { matchType: 'Casual' })).toBe(true);
  });

  it('knows the seasons', () => {
    const season = (relation: 'DURING' | 'BEFORE', name: string) =>
      passes({
        time: 'By ranked season',
        periods: {
          ...DEFAULT_FILTERS.periods,
          'By ranked season': { relation, name },
        },
      });
    expect(season('DURING', '22')).toBe(true);
    expect(season('DURING', '21')).toBe(false);
    expect(season('BEFORE', '22')).toBe(false);
  });

  it('compares whole seconds, and ignores half a time', () => {
    expect(passes({ duration: '≥', durationValue: '5:00' })).toBe(true);
    expect(passes({ duration: '＜', durationValue: '5:00' })).toBe(false);
    expect(passes({ duration: '＜', durationValue: '5:' })).toBe(true);
  });

  it('matches tags', () => {
    const own = { tags: 'Duo, scrim' };
    expect(passes({ tags: 'duo,solo' }, own)).toBe(false);
    expect(passes({ tags: 'duo,solo', tagLogic: 'OR' }, own)).toBe(true);
    expect(passes({ tags: 'duo,solo', tagLogic: 'NAND' }, own)).toBe(true);
    expect(passes({ tags: 'duo,solo', tagLogic: 'NOR' }, own)).toBe(false);
    expect(passes({ tags: 'scr' }, own)).toBe(false);
    expect(passes({ tags: 'scr', partialTags: true }, own)).toBe(true);
  });
});

describe('changeTags', () => {
  it('adds and removes', () => {
    const old = match({ tags: 'duo,scrim' });
    expect(changeTags(old, 'Duo, new', 'Append')).toBe('duo,scrim,new');
    expect(changeTags(old, 'DUO', 'Remove')).toBe('scrim');
    expect(changeTags(old, ' a,b ', 'Overwrite')).toBe('a,b');
  });
});
