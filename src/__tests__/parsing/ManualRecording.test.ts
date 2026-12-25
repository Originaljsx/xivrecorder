const mockPlaySoundAlert = jest.fn();
const mockStartRecording = jest.fn();

jest.mock('../../main/main', () => ({
  send: jest.fn(),
  playSoundAlert: (alert: unknown) => mockPlaySoundAlert(alert),
}));

jest.mock('../../config/ConfigService', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      get: (key: string) =>
        [
          'recordCrystallineConflict',
          'recordRaids',
          'manualRecord',
          'manualRecordSoundAlert',
        ].includes(key),
    }),
  },
}));

jest.mock('../../main/Recorder', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      startRecording: mockStartRecording,
      stop: jest.fn().mockResolvedValue(undefined),
      startBuffer: jest.fn(),
      getAndClearLastFile: jest.fn().mockReturnValue('video.mkv'),
    }),
  },
}));

jest.mock('../../utils/Poller', () => ({
  __esModule: true,
  default: { getInstance: () => ({ isFFXIVRunning: () => true }) },
}));

const mockQueueVideo = jest.fn();

jest.mock('../../main/VideoProcessQueue', () => ({
  __esModule: true,
  default: { getInstance: () => ({ queueVideo: mockQueueVideo }) },
}));

jest.mock('../../main/util', () => ({ emitErrorReport: jest.fn() }));

import FFXIVLogHandler from '../../parsing/FFXIVLogHandler';
import LogHandler from '../../parsing/LogHandler';
import Manual from '../../activitys/Manual';
import { SoundAlerts } from '../../main/types';
import { VideoCategory } from '../../types/VideoCategory';

describe('Manual recording', () => {
  let handler: FFXIVLogHandler;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockStartRecording.mockResolvedValue(undefined);
    LogHandler.activity = undefined;
    LogHandler.overrunning = false;
    LogHandler.setStateChangeCallback(() => {});
    handler = new FFXIVLogHandler('C:\\dummy');
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  const feed = (line: string) => handler.feedLine(line);
  const toggle = () => LogHandler.handleManualRecordingHotKey();

  it('starts and stops on the hotkey and saves the video', async () => {
    await toggle();
    expect(LogHandler.activity).toBeInstanceOf(Manual);
    expect(mockPlaySoundAlert).toHaveBeenLastCalledWith(
      SoundAlerts.MANUAL_RECORDING_START,
    );

    await toggle();
    expect(LogHandler.activity).toBeUndefined();
    expect(mockQueueVideo).toHaveBeenCalledTimes(1);
    expect(mockQueueVideo.mock.calls[0][0].metadata.category).toBe(
      VideoCategory.Manual,
    );
    expect(mockPlaySoundAlert).toHaveBeenLastCalledWith(
      SoundAlerts.MANUAL_RECORDING_STOP,
    );
  });

  it('plays the error sound if the recorder fails to start', async () => {
    mockStartRecording.mockRejectedValue(new Error('Buffer not started'));
    await toggle();
    expect(LogHandler.activity).toBeUndefined();
    expect(mockPlaySoundAlert.mock.calls).toEqual([
      [SoundAlerts.MANUAL_RECORDING_ERROR],
    ]);
  });

  it('does not start while another recording is overrunning', async () => {
    LogHandler.overrunning = true;
    await toggle();
    expect(LogHandler.activity).toBeUndefined();
    expect(mockStartRecording).not.toHaveBeenCalled();
  });

  it('survives a whole CC match', async () => {
    await toggle();
    const manual = LogHandler.activity;

    feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');
    feed('33|2026-03-06T10:32:24.7860000-08:00|80039C5D|40000001|12C|00|00|00|hash');
    expect(LogHandler.activity).toBe(manual);

    feed('33|2026-03-06T10:34:51.5080000-08:00|80039C5D|40000002|12|00|00|00|hash');
    jest.advanceTimersByTime(10);
    expect(LogHandler.activity).toBe(manual);

    feed('01|2026-03-06T10:35:01.5600000-08:00|84|New Gridania|hash');
    expect(LogHandler.activity).toBe(manual);
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
  });

  it('survives raid pulls, a kill and leaving the duty', async () => {
    await toggle();
    const manual = LogHandler.activity;

    feed('01|2026-03-10T20:34:48.2780000+00:00|2B7|Deltascape V1.0 (Savage)|hash');
    feed('260|2026-03-10T20:35:01.0000000+00:00|1|1|0|1|hash');
    feed('260|2026-03-10T20:35:31.0000000+00:00|1|0|0|1|hash');
    expect(LogHandler.activity).toBe(manual);

    feed('260|2026-03-10T20:36:01.0000000+00:00|1|1|0|1|hash');
    feed('33|2026-03-10T20:36:31.0000000+00:00|80037565|40000003|00|00|00|00|hash');
    feed('01|2026-03-10T20:37:00.0000000+00:00|84|New Gridania|hash');
    expect(LogHandler.activity).toBe(manual);
    expect(mockStartRecording).toHaveBeenCalledTimes(1);
  });

  it('survives the log going quiet', async () => {
    await toggle();
    const manual = LogHandler.activity;
    (handler as any).watcher.emit('timeout');
    expect(LogHandler.activity).toBe(manual);
  });
});
