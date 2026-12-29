// Mock Electron main process module to prevent top-level side effects
jest.mock('../../main/main', () => ({
  send: jest.fn(),
  getNativeWindowHandle: jest.fn(),
  playSoundAlert: jest.fn(),
}));

// Mock ConfigService so we don't need ElectronStore
jest.mock('../../config/ConfigService', () => {
  const mockConfig: Record<string, any> = {
    recordCrystallineConflict: true,
    manualRecord: true,
    obsOutputResolution: '1920x1080',
    bufferStoragePath: '/tmp/buffer',
    storagePath: '/tmp/storage',
  };
  return {
    __esModule: true,
    default: {
      getInstance: () => ({
        get: jest.fn((key: string) => mockConfig[key]),
        getNumber: jest.fn((key: string) => mockConfig[key] ?? 0),
        getString: jest.fn((key: string) => mockConfig[key] ?? ''),
        getPath: jest.fn((key: string) => mockConfig[key] ?? ''),
        set: jest.fn(),
        has: jest.fn().mockReturnValue(true),
        on: jest.fn(),
        emit: jest.fn(),
      }),
    },
  };
});

// Mock Recorder so start/stop don't need OBS
jest.mock('../../main/Recorder', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      startRecording: jest.fn().mockResolvedValue(undefined),
      stop: jest.fn().mockResolvedValue(undefined),
      startBuffer: jest.fn(),
      getAndClearLastFile: jest.fn().mockReturnValue(''),
    }),
  },
}));

// Mock Poller
jest.mock('../../utils/Poller', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      isFFXIVRunning: jest.fn().mockReturnValue(false),
    }),
  },
}));

// Mock VideoProcessQueue
jest.mock('../../main/VideoProcessQueue', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      queueVideo: jest.fn(),
    }),
  },
}));

// Mock emitErrorReport from util
jest.mock('../../main/util', () => ({
  emitErrorReport: jest.fn(),
  detectIINACTLogPath: jest.fn(),
  hasNetworkLogs: jest.fn().mockReturnValue(true),
  checkDisk: jest.fn(),
  exists: jest.fn(),
  isFolderOwned: jest.fn(),
  takeOwnershipBufferDir: jest.fn(),
  takeOwnershipStorageDir: jest.fn(),
}));

import fs from 'fs';
import path from 'path';
import FFXIVLogHandler from '../../parsing/FFXIVLogHandler';
import LogHandler from '../../parsing/LogHandler';
import CCMatch from '../../activitys/CCMatch';

describe('FFXIVLogHandler', () => {
  let handler: FFXIVLogHandler;
  const events: { name: string; data?: any }[] = [];

  beforeEach(() => {
    jest.useFakeTimers();

    // Reset static state between tests.
    LogHandler.activity = undefined;
    LogHandler.overrunning = false;
    LogHandler.setStateChangeCallback(() => {});
    events.length = 0;

    // Create handler with a dummy directory (we'll feed lines directly).
    handler = new FFXIVLogHandler('C:\\dummy');

    handler.on('cc-zone-enter', (d) => events.push({ name: 'cc-zone-enter', data: d }));
    handler.on('start-buffer', () => events.push({ name: 'start-buffer' }));
    handler.on('activity-start', (d) => events.push({ name: 'activity-start', data: d }));
    handler.on('activity-end', (d) => events.push({ name: 'activity-end', data: d }));
    handler.on('force-end', () => events.push({ name: 'force-end' }));
    handler.on('preparation', (d) => events.push({ name: 'preparation', data: d }));
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  function feed(line: string) {
    handler.feedLine(line);
  }

  describe('ChangePrimaryPlayer handling', () => {
    it('stores the player entity ID', () => {
      feed('02|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|hash');
      // The handler stores it internally — verify by starting a match.
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');
      feed('33|2026-03-06T10:32:24.7860000-08:00|80039C5D|40000001|12C|00|00|00|hash');

      expect(LogHandler.activity).toBeDefined();
      expect(LogHandler.activity!.playerEntityId).toBe('1032524C');
    });
  });

  describe('CC match lifecycle', () => {
    it('detects CC zone entry', () => {
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');

      const enterEvent = events.find((e) => e.name === 'cc-zone-enter');
      expect(enterEvent).toBeDefined();
      expect(enterEvent!.data.zoneId).toBe(0x40a); // 1034
      expect(enterEvent!.data.zoneName).toBe('Cloud Nine');
    });

    it('emits start-buffer when entering CC zone', () => {
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');

      expect(events.some((e) => e.name === 'start-buffer')).toBe(true);
    });

    it('starts match on ActorControl COMMENCE', () => {
      feed('02|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|hash');
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');
      feed('33|2026-03-06T10:32:24.7860000-08:00|80039C5D|40000001|12C|00|00|00|hash');

      // LogHandler.activity is set synchronously inside startActivity,
      // before the async recorder call.
      expect(LogHandler.activity).toBeDefined();
      expect(LogHandler.activity).toBeInstanceOf(CCMatch);
    });

    it('ends match on ActorControl MATCH_END', () => {
      feed('02|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|hash');
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');
      feed('33|2026-03-06T10:32:24.7860000-08:00|80039C5D|40000001|12C|00|00|00|hash');
      feed('33|2026-03-06T10:34:51.5080000-08:00|80039C5D|40000002|12|00|00|00|hash');
      // MATCH_END defers via setTimeout(0) to wait for TEAM_RESULT
      jest.runAllTimers();

      expect(events.some((e) => e.name === 'activity-end')).toBe(true);
    });

    it('force ends match on zone change away from CC', () => {
      feed('02|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|hash');
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');
      feed('33|2026-03-06T10:32:24.7860000-08:00|80039C5D|40000001|12C|00|00|00|hash');
      // Zone away without MATCH_END first
      feed('01|2026-03-06T10:35:01.5600000-08:00|84|New Gridania|hash');

      expect(events.some((e) => e.name === 'force-end')).toBe(true);
      expect(LogHandler.activity).toBeUndefined();
    });

    it('emits preparation event', () => {
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');
      feed('33|2026-03-06T10:31:54.7970000-08:00|80039C5D|40000004|1E|00|00|00|hash');

      const prepEvent = events.find((e) => e.name === 'preparation');
      expect(prepEvent).toBeDefined();
      expect(prepEvent!.data).toBe(0x1e); // 30 seconds
    });
  });

  describe('combatant tracking', () => {
    it('collects player combatants during CC zone', () => {
      feed('02|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|hash');
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');

      // Add player combatants
      feed('03|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|1E|52|0000|2E|Fenrir|0|0|60000|60000|10000|10000|||92.33|-88.18|12.00|-0.00|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|10075825|Amimi Ami|22|3A|0000|3B|Ifrit|0|0|61500|61500|10000|10000|||-87.67|91.82|12.00|-3.14|hash');

      // NPC combatant — should be ignored
      feed('03|2026-03-06T10:31:51.9220000-08:00|40000724|Tactical Crystal|00|1|0000|00||11350|14470|100|100|100|10000|||0.00|0.00|1.00|-0.00|hash');

      // Start match
      feed('33|2026-03-06T10:32:24.7860000-08:00|80039C5D|40000001|12C|00|00|00|hash');

      const match = LogHandler.activity as CCMatch;
      expect(match).toBeDefined();

      // Should have the 2 player combatants, not the NPC
      expect(match.combatantMap.size).toBe(2);

      const player = match.getCombatant('1032524C');
      expect(player).toBeDefined();
      expect(player!.name).toBe('Hinanawi Tenshi');
      expect(player!.jobId).toBe(0x1e); // NIN
      expect(player!.teamId).toBe(1); // Local player's team
      expect(player!.worldName).toBe('Fenrir');

      const enemy = match.getCombatant('10075825');
      expect(enemy).toBeDefined();
      expect(enemy!.name).toBe('Amimi Ami');
      expect(enemy!.teamId).toBe(2); // Opposite spawn cluster
    });
  });

  describe('match result detection', () => {
    const CRYSTAL_ID = '40000C79';

    function setupMatch() {
      feed('02|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|hash');
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');

      // Local player's cluster (+X, -Y) and the enemy cluster (-X, +Y).
      feed('03|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|1E|52|0000|2E|Fenrir|0|0|60000|60000|10000|10000|||92.33|-88.18|12.00|-0.00|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|103199CA|Astro Phyllite|23|3A|0000|1E|Unicorn|0|0|58500|58500|10000|10000|||89.15|-88.81|12.00|-0.00|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|10075825|Amimi Ami|22|3A|0000|3B|Ifrit|0|0|61500|61500|10000|10000|||-87.67|91.82|12.00|-3.14|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|100F8629|Clavellina Hart|15|64|0000|3A|Garuda|0|0|66000|66000|10000|10000|||-90.85|91.18|12.00|-3.14|hash');
      // Tactical Crystal at the centre.
      feed(`03|2026-03-06T10:31:51.9220000-08:00|${CRYSTAL_ID}|Tactical Crystal|00|1|0000|00||11350|14470|100|100|100|10000|||0.00|0.00|1.00|-0.00|hash`);

      feed('33|2026-03-06T10:32:24.7860000-08:00|80039C5D|40000001|12C|00|00|00|hash');
    }

    function crystalAt(x: number, y: number, t = '10:34:00.0000000') {
      feed(`270|2026-03-06T${t}-08:00|${CRYSTAL_ID}|-1.5709|0000|001E|${x}|${y}|4.0436|hash`);
    }

    function endMatch() {
      feed('33|2026-03-06T10:34:51.5080000-08:00|80039C5D|40000002|12|00|00|00|hash');
      feed('33|2026-03-06T10:34:51.5080000-08:00|80039C5D|40000007|00|00|00|00|hash');
      feed('33|2026-03-06T10:34:51.5080000-08:00|80039C5D|40000007|01|00|00|00|hash');
      jest.runAllTimers();
      const endEvent = events.find((e) => e.name === 'activity-end');
      expect(endEvent).toBeDefined();
      return endEvent!.data.getMetadata();
    }

    it('wins when we pushed the crystal furthest towards the enemy goal', () => {
      setupMatch();
      // Enemy pushed it a bit towards us, then we pushed it most of the way.
      crystalAt(20, -20);
      crystalAt(-60, 60);
      crystalAt(-30, 30);
      const meta = endMatch();
      expect(meta.result).toBe(true);
      expect(meta.resultSource).toBe('crystal');
    });

    it('loses when the enemy pushed the crystal furthest', () => {
      setupMatch();
      crystalAt(-15, 15);
      crystalAt(70, -70);
      const meta = endMatch();
      expect(meta.result).toBe(false);
      expect(meta.resultSource).toBe('crystal');
    });

    it('ignores crystal movement perpendicular to the lane', () => {
      setupMatch();
      crystalAt(50, 50); // sideways
      crystalAt(-10, 10); // slight push by us
      const meta = endMatch();
      expect(meta.result).toBe(true);
      expect(meta.resultSource).toBe('crystal');
    });

    it('also reads crystal position from CombatantMemory (261) lines', () => {
      setupMatch();
      feed(`261|2026-03-06T10:34:00.0000000-08:00|Change|${CRYSTAL_ID}|PosX|-55.0|PosY|55.0|hash`);
      const meta = endMatch();
      expect(meta.result).toBe(true);
      expect(meta.resultSource).toBe('crystal');
    });

    it('ignores crystal samples from before the match commenced', () => {
      feed('02|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|hash');
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|1E|52|0000|2E|Fenrir|0|0|60000|60000|10000|10000|||92.33|-88.18|12.00|-0.00|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|10075825|Amimi Ami|22|3A|0000|3B|Ifrit|0|0|61500|61500|10000|10000|||-87.67|91.82|12.00|-3.14|hash');
      feed(`03|2026-03-06T10:31:51.9220000-08:00|${CRYSTAL_ID}|Tactical Crystal|00|1|0000|00||11350|14470|100|100|100|10000|||0.00|0.00|1.00|-0.00|hash`);
      crystalAt(90, -90, '10:32:00.0000000'); // pre-match placement noise
      feed('33|2026-03-06T10:32:24.7860000-08:00|80039C5D|40000001|12C|00|00|00|hash');
      crystalAt(-20, 20);
      const meta = endMatch();
      expect(meta.result).toBe(true);
    });

    it('does not guess a result from TEAM_RESULT alone', () => {
      setupMatch();
      const meta = endMatch();
      expect(meta.result).toBe(false);
      expect(meta.resultSource).toBe('team-result-unresolved');
    });

    it('reports unknown when there is no crystal data and no TEAM_RESULT', () => {
      setupMatch();
      feed('33|2026-03-06T10:34:51.5080000-08:00|80039C5D|40000002|12|00|00|00|hash');
      jest.runAllTimers();
      const endEvent = events.find((e) => e.name === 'activity-end');
      expect(endEvent!.data.getMetadata().resultSource).toBe('unknown');
    });
  });

  describe('real custom match replay (Clockwork Castletown, 2026-09-19)', () => {
    // The log is real, so it isn't in the repo. Without it the test is skipped.
    const file = path.join(
      __dirname,
      '../../../tests/logs/ffxiv/cc_castletown_custom_loss.log',
    );
    const run = fs.existsSync(file) ? it : it.skip;

    run('reproduces the loss PvpStats recorded for this match', () => {
      // Real IINACT log, filtered to the lines the handler consumes and with
      // player names anonymised. PvpStats recorded: local player on Umbra,
      // Astra won 100.0 to 0.6.
      const lines = fs.readFileSync(file, 'utf-8').split('\n');
      for (const line of lines) {
        if (line.trim()) feed(line.trim());
      }
      jest.runAllTimers();

      const endEvent = events.find((e) => e.name === 'activity-end');
      expect(endEvent).toBeDefined();
      const meta = endEvent!.data.getMetadata();

      expect(meta.zoneName).toBe('Clockwork Castletown');
      expect(meta.combatants.length).toBe(10);
      expect(meta.combatants.filter((c: any) => c._teamId === 1).length).toBe(5);
      expect(meta.combatants.filter((c: any) => c._teamId === 2).length).toBe(5);
      expect(meta.player?._teamId).toBe(1);
      expect(meta.resultSource).toBe('crystal');
      expect(meta.result).toBe(false);
      expect(meta.deaths.length).toBeGreaterThan(0);
    });
  });

  describe('full CC match from real log data', () => {
    it('processes a complete CC match lifecycle', () => {
      // Simulate the real match from the user's log
      feed('02|2026-03-06T10:30:15.2040000-08:00|1032524C|Hinanawi Tenshi|hash');
      feed('01|2026-03-06T10:30:15.2040000-08:00|84|New Gridania|hash');

      // First zone into CC (loading screen)
      feed('01|2026-03-06T10:31:21.0060000-08:00|40A|Cloud Nine|hash');
      expect(events.some((e) => e.name === 'cc-zone-enter')).toBe(true);

      // Second zone into CC (actual arena load)
      feed('01|2026-03-06T10:31:51.9220000-08:00|40A|Cloud Nine|hash');
      feed('02|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|hash');

      // Add all 10 players
      feed('03|2026-03-06T10:31:51.9220000-08:00|1032524C|Hinanawi Tenshi|1E|52|0000|2E|Fenrir|0|0|60000|60000|10000|10000|||92.33|-88.18|12.00|-0.00|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|103199CA|Astro Phyllite|23|3A|0000|1E|Unicorn|0|0|58500|58500|10000|10000|||89.15|-88.81|12.00|-0.00|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|1035B305|Shania Jackson|18|5A|0000|2D|Carbuncle|0|0|55500|55500|10000|10000|||89.35|-86.88|12.00|-0.00|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|10315A70|Ahiru Pal|22|64|0000|1F|Yojimbo|0|0|61500|61500|10000|10000|||88.34|-90.48|12.00|-0.00|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|100E5E50|Kai Sumeragi|19|64|0000|1D|Shinryu|0|0|52500|52500|10000|10000|||86.06|-92.22|12.00|-0.00|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|10075825|Amimi Ami|22|3A|0000|3B|Ifrit|0|0|61500|61500|10000|10000|||-87.67|91.82|12.00|-3.14|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|100F8629|Clavellina Hart|15|64|0000|3A|Garuda|0|0|66000|66000|10000|10000|||-90.85|91.18|12.00|-3.14|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|1033B03E|Maca Llam|1F|64|0000|20|Zeromus|0|0|58500|58500|10000|10000|||-90.65|93.12|12.00|-3.14|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|102DC29B|Ryu Rock|29|64|0000|3C|Ramuh|0|0|61500|61500|10000|10000|||-94.80|89.22|11.98|3.14|hash');
      feed('03|2026-03-06T10:31:51.9220000-08:00|1006AE64|Sui Ca|19|64|0000|2C|Anima|0|0|52500|52500|10000|10000|||-91.66|89.52|12.00|-3.14|hash');

      // Preparation countdown (30 sec)
      feed('33|2026-03-06T10:31:54.7970000-08:00|80039C5D|40000004|1E|00|00|00|hash');

      // Match start
      feed('33|2026-03-06T10:32:24.7860000-08:00|80039C5D|40000001|12C|00|00|00|hash');

      const match = LogHandler.activity as CCMatch;
      expect(match).toBeDefined();
      expect(match.combatantMap.size).toBe(10);
      expect(match.playerEntityId).toBe('1032524C');

      // Verify teams (1 = local player's spawn cluster, 2 = the other)
      const friendly = Array.from(match.combatantMap.values()).filter(
        (c) => c.teamId === 1,
      );
      const enemy = Array.from(match.combatantMap.values()).filter(
        (c) => c.teamId === 2,
      );
      expect(friendly.length).toBe(5);
      expect(enemy.length).toBe(5);
      expect(friendly.map((c) => c.name)).toContain('Kai Sumeragi');
      expect(enemy.map((c) => c.name)).toContain('Sui Ca');

      // Crystal pushed towards the enemy spawn (-X, +Y) = our team winning.
      feed('03|2026-03-06T10:31:51.9220000-08:00|40000724|Tactical Crystal|00|1|0000|00||11350|14470|100|100|100|10000|||0.00|0.00|1.00|-0.00|hash');
      feed('270|2026-03-06T10:33:10.0000000-08:00|40000724|-1.5709|0000|001E|25.0|-25.0|4.0436|hash');
      feed('270|2026-03-06T10:34:50.0000000-08:00|40000724|-1.5709|0000|001E|-80.0641|79.9839|4.0436|hash');

      // Match end + both TEAM_RESULT lines exactly as in the real log.
      feed('33|2026-03-06T10:34:51.5080000-08:00|80039C5D|40000002|12|00|00|00|hash');
      feed('33|2026-03-06T10:34:51.5080000-08:00|80039C5D|40000007|00|00|00|00|hash');
      feed('33|2026-03-06T10:34:51.5080000-08:00|80039C5D|40000007|01|00|00|00|hash');

      const endEvent = events.find((e) => e.name === 'activity-end');
      expect(endEvent).toBeDefined();

      // Verify the match metadata
      const activity = endEvent!.data;
      const meta = activity.getMetadata();
      expect(meta.zoneName).toBe('Cloud Nine');
      expect(meta.combatants.length).toBe(10);
      expect(meta.result).toBe(true);
      expect(meta.resultSource).toBe('crystal');
      expect(meta.player?._teamId).toBe(1);
    });
  });
});
