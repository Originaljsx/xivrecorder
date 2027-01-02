import { MatchReader } from 'pvp-log/match';

const ts = (s: number) =>
  new Date(Date.UTC(2026, 11, 12, 6, 0, s))
    .toISOString()
    .replace('Z', '0000+00:00');
const joined = (s: number, id: string, job: string, x: number, y: number) =>
  `03|${ts(s)}|${id}|Player ${id.slice(-1)}|${job}|64|0000|28|Gilgamesh|0|0|60000|60000|10000|10000|||${x}|${y}|0|0|hash`;
const command = (s: number, id: string) =>
  `33|${ts(s)}|80039C65|${id}|12C|00|00|00|hash`;
const [A, B, C, D] = ['10000001', '10000002', '10000003', '10000004'];

const read = (lines: string[]) => {
  const reader = new MatchReader();
  const matches = lines.flatMap((line) => reader.add(line) ?? []);
  return [...matches, ...[reader.rest() ?? []].flat()];
};

const MATCH = [
  `01|${ts(0)}|45C|the Clockwork Castletown|hash`,
  `02|${ts(0)}|${C}|Player 3|hash`,
  joined(1, A, '13', -88, -29),
  joined(1, B, '18', -87, -30),
  joined(1, C, '29', 86, 30),
  joined(1, D, '2A', 87, 31),
  command(30, '40000001'),
  command(330, '40000002'),
];

test('reads a match with its players and teams', () => {
  const [match, ...others] = read(MATCH);
  expect(others).toEqual([]);
  expect(match).toMatchObject({
    arena: 'ClockworkCastleTown',
    custom: false,
    type: 'Ranked',
    territory: 1116,
    localPlayer: C,
  });
  expect(match!.end - match!.start).toBe(300_000);
  expect(match!.players.map((p) => [p.id, p.job, p.team])).toEqual([
    [A, 19, 'Astra'],
    [B, 24, 'Astra'],
    [C, 41, 'Umbra'],
    [D, 42, 'Umbra'],
  ]);
  expect(match!.players[0]).toMatchObject({ name: 'Player 1', worldId: 0x28 });
});

test('puts someone who joins late on the smaller team', () => {
  const late = MATCH.filter((line) => !line.includes(B));
  late.splice(-1, 0, joined(60, B, '18', 0, 0));
  const match = read(late)[0]!;
  expect(match.players.find((p) => p.id === B)?.team).toBe('Astra');
});

test('skips other places and matches without an end', () => {
  expect(
    read([`01|${ts(0)}|81|Limsa Lominsa|hash`, ...MATCH.slice(1)]),
  ).toEqual([]);
  expect(read([...MATCH.slice(0, -1), ...MATCH])).toHaveLength(1);
});

test('counts a knockout right before the end, whenever the log has it', () => {
  const ko = (s: number) => `25|${ts(s)}|${C}|Player 3|${A}|Player 1|hash`;
  const empty = (s: number) =>
    `37|${ts(s)}|${C}|Player 3||0|60000|5000|10000|0||86|30|0|0|hash`;
  const [late] = read([...MATCH, ko(331), ko(340)]);
  const t = late!.end - 1000;
  expect(late!.deaths).toEqual([{ player: C, killer: A, t }]);
  expect(late!.stats[A]?.scores?.kills).toBe(1);

  const start = MATCH.slice(0, -1);
  const end = MATCH.slice(-1);
  // No line at all.
  const [missing] = read([...start, empty(329), ...end]);
  expect(missing!.deaths).toMatchObject([{ player: C, t }]);
  // Already out, and only counted once.
  const [once] = read([...start, empty(326), ko(328), empty(329), ...end]);
  expect(once!.deaths).toHaveLength(1);
  // After the match was over.
  const [over] = read([...MATCH, ko(333)]);
  expect(over!.deaths).toEqual([]);
});

test('tells casual and custom matches apart', () => {
  const typeOf = (content: string) =>
    read(MATCH.map((line) => line.replace('80039C65', `8003${content}`)))[0]
      ?.type;
  expect(typeOf('9C64')).toBe('Casual');
  expect(typeOf('9C66')).toBe('Custom');
  expect(typeOf('FFFF')).toBeUndefined();
});

test('goes on with the match after a disconnect', () => {
  const gone = [A, B, C, D].map((id) => `04|${ts(100)}|${id}|hash`);
  const back = [
    `01|${ts(160)}|45C|the Clockwork Castletown|hash`,
    `02|${ts(160)}|${C}|Player 3|hash`,
    ...[A, B, C, D].map((id) => joined(161, id, '13', 0, 0)),
  ];
  const [match, ...others] = read([
    ...MATCH.slice(0, -1),
    ...gone,
    ...back,
    `04|${ts(200)}|${A}|hash`,
    ...MATCH.slice(-1),
  ]);
  expect(others).toEqual([]);
  expect(match!.end - match!.start).toBe(300_000);
  expect(match!.replay!.actors.map(({ away }) => away)).toEqual([
    [200_000 - 1000],
    undefined,
    undefined,
    undefined,
  ]);
});

test('a match that was left is over', () => {
  const left = [`01|${ts(100)}|81|Limsa Lominsa|hash`];
  expect(read([...MATCH.slice(0, -1), ...left, ...MATCH.slice(-1)])).toEqual(
    [],
  );
});

test('the Series EXP says who won', () => {
  const wonOf = (s: number, text: string, code = '0040') =>
    read([...MATCH, `00|${ts(s)}|${code}||${text}|hash`])[0]?.won;
  expect(wonOf(330, 'Player 3 acquires 900 Series EXP.')).toBe(true);
  expect(wonOf(331, 'Player 3 acquires 700 Series EXP.', '0840')).toBe(false);
  expect(wonOf(330, 'You gain 702,900 archer experience points.')).toBe(
    undefined,
  );
  expect(wonOf(330, 'Player 3 acquires 1,900 Series EXP.')).toBe(undefined);
  // In any language.
  expect(wonOf(330, 'Player 3は900シリーズEXPを得た。')).toBe(true);
  expect(wonOf(330, 'Player 3は７００シリーズEXPを得た。')).toBe(false);
  expect(wonOf(330, 'Vous gagnez 702 900 points.')).toBe(undefined);
  expect(wonOf(330, 'Du erhältst 702.900 Punkte.')).toBe(undefined);
  expect(wonOf(330, 'Player 3 says 900 Series EXP.', '000A')).toBe(undefined);
  const early = `00|${ts(329)}|0040||Player 3 acquires 900 Series EXP.|hash`;
  expect(read([...MATCH.slice(0, -1), early, ...MATCH.slice(-1)])[0]?.won).toBe(
    true,
  );
});

test('leaves out the crystal if the log only has it now and then', () => {
  const crystal = `03|${ts(1)}|40000009|Tactical Crystal|00|1|0000|00||11350|14470|100|100|100|10000|||0|0|1|0|hash`;
  const placed = (s: number, x: number, y: number) =>
    `270|${ts(s)}|40000009|0|0|0|${x}|${y}|1|hash`;
  const wayOf = (...lines: string[]) =>
    read([
      ...MATCH.slice(0, 2),
      crystal,
      ...MATCH.slice(2, -1),
      ...lines,
      ...MATCH.slice(-1),
    ])[0]?.replay?.actors.find((a) => a.kind === 'crystal')?.pos.length;
  expect(wayOf()).toBe(0);
  expect(wayOf(placed(60, 0, -3))).toBe(10);
  const late = `261|${ts(61)}|Change|40000009|PosX|2|PosY|-1|hash`;
  expect(wayOf(placed(60, 0, -3), late)).toBe(10);
  // OverlayPlugin was started in the middle of it.
  expect(wayOf(placed(60, 0, -3), placed(90, 30, -30))).toBe(0);
});

test('the crystal can move a last time right after the end', () => {
  const crystal = `03|${ts(1)}|40000009|Tactical Crystal|00|1|0000|00||11350|14470|100|100|100|10000|||0|0|1|0|hash`;
  const placed = (s: number, y: number) =>
    `270|${ts(s)}|40000009|0|0|0|0|${y}|1|hash`;
  const [match] = read([
    ...MATCH.slice(0, 2),
    crystal,
    ...MATCH.slice(2, -1),
    placed(300, -3),
    ...MATCH.slice(-1),
    placed(330.3, -4),
    placed(332, 0),
  ]);
  const pos = match?.replay?.actors.find((a) => a.kind === 'crystal')?.pos;
  expect(pos?.filter((_, i) => i % 5 === 2)).toEqual([0, -3, -4]);
});

test('the crystal says when it gets to a goal', () => {
  const goalOf = (x: number, y: number) => {
    const at = ['100|100|100|10000||', x, y, 0, 0].join('|');
    const self = '40000009|Tactical Crystal';
    const none = '0|'.repeat(16);
    const goal = `21|${ts(330.1)}|${self}|7034|unknown_7034|${self}|${none}${at}|${at}|000007F3|0|1|00||01|7034|7034|3.1|hash`;
    return read([...MATCH, goal])[0]?.goal;
  };
  expect(goalOf(60, 0)).toBe('Astra');
  expect(goalOf(-60, 0)).toBe('Umbra');
  expect(goalOf(0, -5)).toBe(undefined);
});
