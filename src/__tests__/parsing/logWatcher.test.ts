import fs from 'fs';
import path from 'path';
import { toggleManualRecording } from '../../main/recording';
import { state } from '../../main/status';
import { SoundAlerts, type VideoQueueItem } from '../../main/types';
import { createLogHandler } from '../../parsing/logWatcher';
import { VideoCategory } from '../../types/VideoCategory';

const mockStart = jest.fn();
const mockQueue = jest.fn();
const mockSend = jest.fn();
jest.mock('../../config/settings', () => ({ getSetting: () => true }));
jest.mock('../../main/window', () => ({
  send: (...args: unknown[]) => mockSend(...args),
  redrawPreview: jest.fn(),
  reportError: jest.fn(),
}));
jest.mock('../../main/game', () => ({ isGameRunning: () => true }));
jest.mock('../../main/videoQueue', () => ({
  queueVideo: (item: unknown) => mockQueue(item),
}));
jest.mock('../../main/recorder', () => ({
  startRecording: (offset: number) => mockStart(offset),
  stop: async () => 'video.mkv',
  startBuffer: jest.fn(),
}));

const T = '2026-03-06T10:32:24.7860000-08:00';
const ZONE = {
  arena: `01|${T}|40A|Cloud Nine|hash`,
  raid: `01|${T}|2B7|Deltascape V1.0 (Savage)|hash`,
  city: `01|${T}|84|New Gridania|hash`,
};
const PLAYER = `02|${T}|1032524C|Hinanawi Tenshi|hash`;
const control = (command: string, time = T) =>
  `33|${time}|80039C5D|${command}|12C|00|00|00|hash`;
const COMMENCE = control('40000001');
const MATCH_END = control('40000002', '2026-03-06T10:34:51.5080000-08:00');
const VICTORY = control('40000003');
const FADE_OUT = control('40000005');
const RECOMMENCE = control('40000006');
const COMBAT = `260|${T}|1|1|0|1|hash`;
const NO_COMBAT = `260|${T}|1|0|0|1|hash`;
const ability = (source: string, target: string) =>
  `21|${T}|${source}|A|5EFA|Dosis|${target}|B|326A0E|hash`;
const countdown = (seconds: number) =>
  `00|${T}|0139||Battle commencing in ${seconds} seconds! (A)|hash`;

const combatant = (id: string, name: string, x: number, y: number) =>
  `03|${T}|${id}|${name}|1E|52|0000|2E|Fenrir|0|0|1|1|1|1|||${x}|${y}|12.00|0|hash`;
const CRYSTAL = '40000C79';
const crystalAt = (x: number, y: number) =>
  `270|${T}|${CRYSTAL}|-1.5709|0000|001E|${x}|${y}|4.0436|hash`;
const ARRIVAL = [
  PLAYER,
  ZONE.arena,
  combatant('1032524C', 'Hinanawi Tenshi', 92, -88),
  combatant('103199CA', 'Astro Phyllite', 89, -89),
  combatant('10075825', 'Amimi Ami', -88, 92),
  combatant('100F8629', 'Clavellina Hart', -91, 91),
  combatant(CRYSTAL, 'Tactical Crystal', 0, 0),
];

const enter = jest.fn();
let feed: (...lines: string[]) => void;

/** Waits for the seconds after the end. */
const saved = async () => {
  await jest.advanceTimersByTimeAsync(10_000);
  return mockQueue.mock.calls.map(([item]: [VideoQueueItem]) => item);
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.spyOn(console, 'info').mockImplementation(() => {});
  mockStart.mockResolvedValue(undefined);
  Object.assign(state, {
    activity: undefined,
    overrunning: false,
    obsActive: true,
  });
  const { onLine } = createLogHandler(enter);
  feed = (...lines) => lines.forEach(onLine);
});
afterEach(() => jest.useRealTimers());

describe('matches', () => {
  it('records from the start to a few seconds after the end', async () => {
    feed(...ARRIVAL);
    expect(enter).toHaveBeenCalledTimes(1);
    expect(state.activity).toBeUndefined();
    feed(COMMENCE);
    expect(state.activity).toMatchObject({ zoneName: 'Cloud Nine' });
    feed(
      `25|${T}|10075825|Amimi Ami|1032524C|Hinanawi Tenshi|hash`,
      crystalAt(-60, 60),
      MATCH_END,
    );
    const [item] = await saved();
    expect(item.suffix).toBe('Hinanawi Tenshi - Cloud Nine - CC Match');
    expect(item.metadata).toMatchObject({
      category: 'Crystalline Conflict',
      zoneID: 1034,
      zoneName: 'Cloud Nine',
      overrun: 6,
      deaths: [{ name: 'Amimi Ami', killerName: 'Hinanawi Tenshi' }],
      player: {
        _entityId: '1032524C',
        _name: 'Hinanawi Tenshi',
        _jobId: 30,
        _level: 52,
        _worldName: 'Fenrir',
        _teamId: 1,
      },
    });
    expect(item.metadata.duration).toBeCloseTo(152.722);
    expect(item.metadata.combatants.map((c) => c._teamId)).toEqual([
      1, 1, 2, 2,
    ]);
  });

  it('knows custom matches', async () => {
    feed(PLAYER, `01|${T}|424|Cloud Nine|hash`, COMMENCE, MATCH_END);
    const [item] = await saved();
    expect(item.suffix).toBe('Unknown - Cloud Nine - Custom CC');
  });

  const positions = (x: number, y: number) =>
    `261|${T}|Change|${CRYSTAL}|PosX|${x}|PosY|${y}|hash`;
  it.each([
    ['pushed further', [crystalAt(20, -20), crystalAt(-60, 60)], true],
    ['pushed less', [crystalAt(-15, 15), crystalAt(70, -70)], false],
    ['sideways', [crystalAt(50, 50), crystalAt(-10, 10)], true],
    ['from memory lines', [positions(-55, 55)], true],
  ])('gets the result from the crystal: %s', async (_, lines, result) => {
    // Before the start it doesn't count.
    feed(...ARRIVAL, crystalAt(90, -90), COMMENCE, ...lines, MATCH_END);
    const [item] = await saved();
    expect(item.metadata).toMatchObject({ result, resultSource: 'crystal' });
  });

  it('does not guess without the crystal', async () => {
    feed(...ARRIVAL, COMMENCE, MATCH_END);
    const [item] = await saved();
    expect(item.metadata).toMatchObject({
      result: false,
      resultSource: 'unknown',
    });
  });

  it('ends right away when leaving', async () => {
    feed(...ARRIVAL, COMMENCE, ZONE.city);
    expect(state.activity).toBeUndefined();
    const [item] = await saved();
    expect(item.metadata.overrun).toBe(0);
  });

  // Real log, so it's not in the repo.
  const file = path.join(
    __dirname,
    '../../../tests/logs/ffxiv/cc_castletown_custom_loss.log',
  );
  const run = fs.existsSync(file) ? it : it.skip;
  run('gets the same result as PvpStats for a real match', async () => {
    feed(...fs.readFileSync(file, 'utf-8').split('\n'));
    const [{ metadata }] = await saved();
    expect(metadata).toMatchObject({
      zoneName: 'Clockwork Castletown',
      result: false,
      resultSource: 'crystal',
      player: { _teamId: 1 },
    });
    const teams = metadata.combatants.map((c) => c._teamId);
    expect(teams.filter((t) => t === 1)).toHaveLength(5);
    expect(teams.filter((t) => t === 2)).toHaveLength(5);
  });
});

describe('raids', () => {
  beforeEach(() => feed(PLAYER, ZONE.raid));
  const PULL = ability('106950F6', '4000147A');

  it.each([
    ['kill', [COMBAT, VICTORY, NO_COMBAT], true],
    ['wipe', [COMBAT, FADE_OUT, NO_COMBAT], false],
    ['neither', [COMBAT, NO_COMBAT], false],
    ['kill in ACT', [PULL, VICTORY], true],
    ['wipe in ACT', [PULL, FADE_OUT], false],
    ['left', [COMBAT, ZONE.city], false],
    ['both ways to start', [PULL, COMBAT, NO_COMBAT], false],
  ])('records a pull: %s', async (_, lines, result) => {
    feed(...lines);
    const items = await saved();
    expect(items).toHaveLength(1);
    expect(items[0].suffix).toBe('Unknown - Deltascape V1.0 (Savage) - Pull 1');
    expect(items[0].metadata).toMatchObject({
      category: 'Raids',
      zoneID: 0x2b7,
      tag: 'Pull 1',
      result,
    });
  });

  it('counts pulls and forgets the last result', async () => {
    feed(COMBAT, FADE_OUT, NO_COMBAT, RECOMMENCE, COMBAT, VICTORY, NO_COMBAT);
    const items = await saved();
    expect(items.map((i) => [i.metadata.tag, i.metadata.result])).toEqual([
      ['Pull 1', false],
      ['Pull 2', true],
    ]);
  });

  it.each([
    ['only ACT changed', `260|${T}|1|1|1|0|hash`],
    ['enemy on enemy', ability('4000147A', '4000147B')],
    ['player on player', ability('106950F6', '106950F6')],
  ])('does not start on %s', (_, line) => {
    feed(line);
    expect(state.activity).toBeUndefined();
  });

  it('does not end when only ACT changed', () => {
    feed(PULL, `260|${T}|1|0|1|0|hash`);
    expect(state.activity).toBeDefined();
  });

  it('does not start outside of raids', () => {
    feed(ZONE.city, countdown(15), COMBAT, PULL);
    feed(ZONE.arena, COMBAT);
    expect(state.activity).toBeUndefined();
  });

  it('starts at the countdown, or 5 seconds before', () => {
    feed(countdown(22), countdown(10), COMBAT);
    expect(mockStart).toHaveBeenLastCalledWith(22);
    feed(NO_COMBAT, COMBAT);
    expect(mockStart).toHaveBeenLastCalledWith(5);
  });
});

describe('manual recordings', () => {
  const sounds = () =>
    mockSend.mock.calls.filter(([e]) => e === 'playAudio').map(([, s]) => s);

  it('start and stop with the hotkey', async () => {
    await toggleManualRecording();
    expect(state.activity?.category).toBe(VideoCategory.Manual);
    await toggleManualRecording();
    const [item] = await saved();
    expect(item.metadata.category).toBe(VideoCategory.Manual);
    expect(sounds()).toEqual([
      SoundAlerts.MANUAL_RECORDING_START,
      SoundAlerts.MANUAL_RECORDING_STOP,
    ]);
  });

  it('play a sound if OBS fails', async () => {
    mockStart.mockRejectedValue(new Error('Buffer not started'));
    await toggleManualRecording();
    expect(state.activity).toBeUndefined();
    expect(sounds()).toEqual([SoundAlerts.MANUAL_RECORDING_ERROR]);
  });

  it('do not start while another recording ends', async () => {
    state.overrunning = true;
    await toggleManualRecording();
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('are not stopped by matches and raids', async () => {
    await toggleManualRecording();
    const { activity } = state;
    feed(...ARRIVAL, COMMENCE, MATCH_END, ZONE.city);
    feed(ZONE.raid, COMBAT, NO_COMBAT, COMBAT, VICTORY, ZONE.city);
    expect(state.activity).toBe(activity);
    expect(mockStart).toHaveBeenCalledTimes(1);
  });
});
