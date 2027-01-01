import type { RendererVideo } from 'main/types';
import type { Match } from 'ccstats/types';
import { DEFAULT_FILTERS, filterMatches } from 'ccstats/stats/filter';
import {
  computeCredit,
  computeJobStats,
  computePlayerStats,
  computeRecords,
  computeSummary,
} from 'ccstats/stats/compute';
import { rankString, timeSpan, totalCredit } from 'ccstats/stats/match';
import { LIMIT_BREAK_MARKERS, markersOf } from 'renderer/videos';
import { VideoCategory } from 'types/VideoCategory';

const matchStart = Date.parse('2026-11-30T02:47:47.104Z');

const sampleMatch: Match = {
  id: 'match-1',
  timelineId: 'tl-1',
  dutyStart: matchStart - 64_000,
  matchStart,
  matchEnd: matchStart + 361_000,
  arena: 'Palaistra',
  matchType: 'Ranked',
  territoryId: 1032,
  winner: 'Umbra',
  localPlayer: 'Ego Monster Gilgamesh',
  localTeam: 'Astra',
  isOvertime: true,
  duration: 361,
  rankBefore: { tier: 'Omega', riser: 1, stars: 0, credit: 2149 },
  rankAfter: { tier: 'Omega', riser: 1, stars: 0, credit: 2048 },
  teams: {
    Astra: {
      progress: 46.5,
      kills: 15,
      deaths: 10,
      assists: 43,
      damageDealt: 4266896,
      damageTaken: 3252183,
      hpRestored: 3020205,
      players: [
        {
          name: 'Ego Monster',
          world: 'Gilgamesh',
          job: 'SGE',
          jobId: 40,
          team: 'Astra',
          kills: 3,
          deaths: 0,
          assists: 12,
          damageDealt: 1096197,
          damageTaken: 692676,
          hpRestored: 606000,
          timeOnCrystal: 69,
        },
        {
          name: 'Sparrow Hawk',
          world: 'Seraph',
          job: 'DRG',
          jobId: 22,
          team: 'Astra',
          kills: 4,
          deaths: 3,
          assists: 7,
          damageDealt: 861849,
          damageTaken: 614947,
          hpRestored: 557005,
          timeOnCrystal: 91,
        },
      ],
    },
    Umbra: {
      progress: 50,
      kills: 10,
      deaths: 15,
      assists: 26,
      damageDealt: 3252183,
      damageTaken: 4266896,
      hpRestored: 3161991,
      players: [
        {
          name: 'Fye Alanyk',
          world: 'Diabolos',
          job: 'VPR',
          jobId: 41,
          team: 'Umbra',
          kills: 1,
          deaths: 4,
          assists: 4,
          damageDealt: 856513,
          damageTaken: 1211565,
          hpRestored: 759391,
          timeOnCrystal: 95,
        },
      ],
    },
  },
  timeline: {
    limitBreaks: [
      {
        actionId: 39190, // World-swallower (enemy)
        timestamp: matchStart + 51_192,
        effectTimestamp: matchStart + 51_596,
        actor: 'Fye Alanyk',
        actorWorld: 'Diabolos',
        targets: ['Sparrow Hawk'],
        ghosted: false,
      },
      {
        actionId: 29497, // Sky High (friendly teammate)
        timestamp: matchStart + 90_000,
        actor: 'Sparrow Hawk',
        actorWorld: 'Seraph',
        targets: [],
        ghosted: true,
      },
      {
        actionId: 29266, // Mesotes (local player)
        timestamp: matchStart + 120_000,
        effectTimestamp: matchStart + 120_600,
        actor: 'Ego Monster',
        actorWorld: 'Gilgamesh',
        targets: ['Fye Alanyk'],
        ghosted: false,
      },
    ],
    kills: [],
    mapEvents: [{ timestamp: matchStart + 150_000, type: 'SpecialEvent' }],
    crystalPosition: [],
    teamProgress: {},
    teamMidProgress: {
      Umbra: [
        { t: matchStart + 40_000, p: 50 },
        { t: matchStart + 60_000, p: 100 },
      ],
    },
    keyCasts: {},
    actions: {},
  },
};

const sampleVideo: RendererVideo = {
  category: VideoCategory.CrystallineConflict,
  duration: 366,
  date: matchStart,
  result: false,
  zoneID: 1032,
  zoneName: 'The Palaistra',
  overrun: 6,
  combatants: [],
  player: { _name: 'Ego Monster', _jobId: 40, _teamId: 1 },
  pvpStats: sampleMatch,
  videoName: 'match.mp4',
  mtime: matchStart,
  videoSource: '/tmp/match.mp4',
  isProtected: false,
  multiPov: [],
  uniqueId: 'u1',
};

const SETTINGS = {
  deathMarkers: 0,
  limitBreakMarkers: 0,
  matchEventMarkers: false,
  linkPvpStats: true,
};

test('shows None / Own / Team / All limit breaks below the video', () => {
  const [none, own, team, all] = LIMIT_BREAK_MARKERS.map((_, index) =>
    markersOf(
      sampleVideo,
      { ...SETTINGS, limitBreakMarkers: index },
      sampleMatch.timeline,
    ),
  );
  expect(none).toEqual([]);
  expect(own).toEqual([
    {
      kind: 'limitBreak',
      at: matchStart + 120_000,
      side: 'own',
      ghosted: false,
      text: 'Ego Monster (SGE): Mesotes → Fye Alanyk',
    },
  ]);
  expect(team?.map((m) => m.text)).toEqual([
    'Sparrow Hawk (DRG): Sky High [ghosted]',
    'Ego Monster (SGE): Mesotes → Fye Alanyk',
  ]);
  expect(all).toHaveLength(3);
  expect(all?.[0]).toMatchObject({
    side: 'enemy',
    text: 'Fye Alanyk (VPR): World-swallower → Sparrow Hawk',
  });
});

test('shows checkpoints, overtime and map events below the video', () => {
  const events = markersOf(
    sampleVideo,
    { ...SETTINGS, matchEventMarkers: true },
    sampleMatch.timeline,
  );
  expect(events.map((e) => [e.text, e.at - matchStart])).toEqual([
    ['Special map event occurred', 150_000],
    ['Umbra breached checkpoint', 60_000],
    ['Overtime started', 300_000],
  ]);
});

describe('CCStats aggregation', () => {
  const winMatch: Match = {
    ...sampleMatch,
    id: 'match-2',
    dutyStart: matchStart + 540_000,
    matchStart: matchStart + 600_000,
    matchEnd: matchStart + 810_000,
    winner: 'Astra',
    isOvertime: false,
    duration: 210,
    rankBefore: { tier: 'Omega', riser: 1, stars: 0, credit: 2048 },
    rankAfter: { tier: 'Omega', riser: 1, stars: 0, credit: 2148 },
  };
  const matches = [winMatch, sampleMatch];

  it('computes summary like the PvpStats Summary tab', () => {
    const s = computeSummary(matches);
    expect(s.all).toEqual({ matches: 2, wins: 1, losses: 1 });
    expect(s.localJobs[0]?.name).toBe('SGE');
    expect(s.arenas[0]?.name).toBe('Palaistra');
    expect(s.teammates[0]?.name).toBe('Sparrow Hawk');
    expect(s.opponents[0]?.name).toBe('Fye Alanyk');
    expect(s.local.perMatch.kills).toBeCloseTo(3);
    // KDA = (K + A) / max(D, 1) over both matches
    expect(s.local.derived.kda).toBeCloseTo(30);
  });

  it('filters matches by result, player, and recording', () => {
    expect(
      filterMatches(
        matches,
        { ...DEFAULT_FILTERS, recordedOnly: true },
        undefined,
        (m) => m.id === 'match-1',
      ),
    ).toHaveLength(1);
    expect(
      filterMatches(matches, { ...DEFAULT_FILTERS, result: 'Win' }),
    ).toHaveLength(1);
    expect(
      filterMatches(matches, {
        ...DEFAULT_FILTERS,
        otherPlayer: 'fye',
        otherSide: 'Opponent',
      }),
    ).toHaveLength(2);
    expect(
      filterMatches(matches, {
        ...DEFAULT_FILTERS,
        otherPlayer: 'fye',
        otherSide: 'Teammate',
      }),
    ).toHaveLength(0);
    expect(
      filterMatches(matches, { ...DEFAULT_FILTERS, localJob: 'HEALER' }),
    ).toHaveLength(2);
    expect(
      filterMatches(matches, { ...DEFAULT_FILTERS, localJob: 'TANK' }),
    ).toHaveLength(0);
  });

  it('computes job stats, player stats, records, and credit', () => {
    const jobs = computeJobStats(matches, {
      local: true,
      teammate: false,
      opponent: false,
      spectated: false,
    });
    const sge = jobs.find((j) => j.job.abbr === 'SGE');
    expect(sge?.all).toEqual({ matches: 2, wins: 1, losses: 1 });

    const players = computePlayerStats(matches);
    const fye = players.find((p) => p.name === 'Fye Alanyk');
    // Fye's own results (Umbra) vs. our results against Fye
    expect(fye?.all).toEqual({ matches: 2, wins: 1, losses: 1 });
    expect(fye?.opponent).toEqual({ matches: 2, wins: 1, losses: 1 });
    expect(fye?.favoredJob).toBe('VPR');

    const records = computeRecords(matches);
    const texts = new Map(
      records.flatMap((g) => g.items).map((r) => [r.label, r.text]),
    );
    expect(texts.get('Most damage dealt')).toBe('1096197');
    expect(texts.get('Shortest match')).toBe('3:30');
    expect(texts.get('Longest win streak')).toBe('1');

    const credit = computeCredit(matches);
    expect(credit.map((c) => [c.before, c.after])).toEqual([
      [2149, 2048],
      [2048, 2148],
    ]);
  });

  it('formats ranks and times like PvpStats', () => {
    expect(
      rankString({ tier: 'Omega', riser: 1, stars: 0, credit: 2048 }),
    ).toBe('Omega   2048');
    expect(rankString({ tier: 'Diamond', riser: 3, stars: 2, credit: 0 })).toBe(
      'Diamond 3   ★★☆',
    );
    expect(
      totalCredit({ tier: 'Diamond', riser: 5, stars: 0, credit: 0 }),
    ).toBe(-1500);
    expect(totalCredit({ tier: 'Bronze', riser: 3, stars: 0, credit: 0 })).toBe(
      -5700,
    );
    expect(timeSpan(361)).toBe('6:01');
  });
});
