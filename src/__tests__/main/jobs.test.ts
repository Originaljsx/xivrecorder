import { ffxivJobs } from '../../main/constants';

// ClassJob ids from the game's data.
const JOBS: Record<string, number> = {
  PLD: 19,
  MNK: 20,
  WAR: 21,
  DRG: 22,
  BRD: 23,
  WHM: 24,
  BLM: 25,
  SMN: 27,
  SCH: 28,
  NIN: 30,
  MCH: 31,
  DRK: 32,
  AST: 33,
  SAM: 34,
  RDM: 35,
  BLU: 36,
  GNB: 37,
  DNC: 38,
  RPR: 39,
  SGE: 40,
  VPR: 41,
  PCT: 42,
};

describe('ffxivJobs', () => {
  it('has every job under its game id', () => {
    const ids = Object.fromEntries(
      Object.entries(ffxivJobs).map(([id, j]) => [j?.abbreviation, Number(id)]),
    );
    expect(ids).toEqual(JOBS);
  });
});
