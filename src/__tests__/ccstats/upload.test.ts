import { gunzipSync } from 'node:zlib';
import { MatchReader } from 'pvp-log';
import type { GameResults } from 'ccstats/data/results';

import { buildMatch } from 'ccstats/data/build';
import { buildTimeline } from 'ccstats/data/timeline';
import { isShareable, matchFor } from 'ccstats/upload/match';

const ts = (s: number) =>
  new Date(Date.UTC(2026, 11, 12, 6, 0, s))
    .toISOString()
    .replace('Z', '0000+00:00');
const joined = (id: string, job: string, x: number) =>
  `03|${ts(1)}|${id}|Player ${id.slice(-1)}|${job}|64|0000|3F|Gilgamesh|0|0|60000|60000|10000|10000|||${x}|0|0|0|hash`;
const command = (s: number, id: string) =>
  `33|${ts(s)}|80039C65|${id}|12C|00|00|00|hash`;

const reader = new MatchReader();
[
  `01|${ts(0)}|45C|the Clockwork Castletown|hash`,
  `02|${ts(0)}|10000001|Player 1|hash`,
  joined('10000001', '13', -88),
  joined('10000002', '18', -87),
  joined('10000003', '29', 86),
  command(30, '40000001'),
  command(330, '40000002'),
].forEach((line) => reader.add(line));
const log = reader.rest();

const scored = (name: string, job: number, team: number) => ({
  name,
  world: 63,
  job,
  team,
  tier: 4,
  kills: 1,
  deaths: 2,
  assists: 3,
  damageDealt: 400_001,
  damageTaken: 500_002,
  hpRestored: 600_003,
  timeOnCrystal: 70,
});

/** Player 2 left before the end. */
const results = (duty: number): GameResults => ({
  seen: log!.end + 5000,
  duty,
  duration: 300,
  before: { tier: 4, riser: 2, stars: 1, credit: 0 },
  after: { tier: 4, riser: 2, stars: 2, credit: 0 },
  result: 1,
  progress: [1000, 455],
  players: [scored('Player 1', 19, 0), scored('Player 3', 41, 1)],
});

const RANKED = 913;
const CASUAL = 912;
const match = buildMatch(log!, results(RANKED));

describe('uploads', () => {
  it('only sends ranked matches with the scores of the results screen', () => {
    expect(isShareable(match)).toBe(true);
    expect(isShareable(buildMatch(log!, results(CASUAL)))).toBe(false);
    expect(isShareable(buildMatch(log!, undefined))).toBe(false);
  });

  it('sends the scoreboard, and who left', async () => {
    const sent = await matchFor(match, {}, { details: false, timeline: false });
    expect(sent).toMatchObject({
      map: 'ClockworkCastleTown',
      durationS: 300,
      winner: 'Astra',
      progress: { Astra: 100, Umbra: 45.5 },
      replay: null,
      timeline: null,
      uploader: { name: 'Player 1', world: 'Gilgamesh' },
    });
    expect(sent.players[0]).toMatchObject({
      name: 'Player 1',
      job: 'PLD',
      tier: 4,
      damageDealt: 400_001,
      damageTaken: 500_002,
      hpRestored: 600_003,
      crystalS: 70,
      advanced: null,
    });
  });

  it('only sends the details that were agreed to', async () => {
    const { players, stats, deaths, keyActions, replay } = log!;
    const crystalPosition = [{ t: log!.start, p: 0 }];
    const details = {
      timeline: { ...buildTimeline(log!)!, crystalPosition },
      log: { players, stats, deaths, keyActions },
      replay,
    };
    const without = await matchFor(match, details, {
      details: true,
      timeline: false,
    });
    expect(without.timeline).toBeNull();
    expect(without.left.map((p) => p.name)).toEqual(['Player 2']);
    const sent = await matchFor(match, details, {
      details: true,
      timeline: true,
    });
    const json = gunzipSync(Buffer.from(sent.timeline ?? '', 'base64'));
    expect(JSON.parse(json.toString())).toBeInstanceOf(Object);

    const timeline = { ...details.timeline, crystalPosition: [] };
    const noCrystal = await matchFor(
      match,
      { ...details, timeline },
      { details: true, timeline: true },
    );
    expect(noCrystal).toMatchObject({ replay: null, timeline: null });
  });
});
