/**
 * Detects CC matches and raid pulls in the IINACT log.
 *
 * CC: a zone change (01) to a CC arena, then ActorControl (33) 40000001 for the
 * start and 40000002 for the end. The result comes from how far each team
 * pushed the crystal, which is also the game's rule on a timeout. PvpStatsLink
 * replaces it later if it can.
 * Teams are relative: 1 is the local player's, 2 the enemy's.
 *
 * Raids: in Savage and Ultimate zones, a pull is from entering to leaving
 * combat (260).
 * ACT doesn't have 260, so the first ability on an NPC (21) also starts a pull.
 * VICTORY (40000003) or FADE_OUT (40000005) gives the result.
 */
import { EventEmitter } from 'events';
import LogHandler from './LogHandler';
import IINACTLogWatcher from './IINACTLogWatcher';
import ACTLogLine from './ACTLogLine';
import CCMatch from '../activitys/CCMatch';
import RaidEncounter from '../activitys/RaidEncounter';
import Combatant from '../main/Combatant';
import { ActorControlType } from '../main/constants';
import { VideoCategory } from '../types/VideoCategory';
import {
  isCCTerritory,
  isPlayerEntity,
  isTacticalCrystal,
  assignTeamsBySpawn,
  teamForPosition,
  crystalProgressAlongLane,
  Point2,
  SpawnTeams,
} from './ffxivutils';

export default class FFXIVLogHandler extends EventEmitter {
  private watcher: IINACTLogWatcher;

  private playerEntityId: string | undefined;

  private playerName: string | undefined;

  private currentZoneId: number | undefined;

  private currentZoneName: string | undefined;

  /** In a CC arena, waiting for the match to start. */
  private inCCZone = false;

  private matchStarted = false;

  private crystalEntityId: string | undefined;

  private crystalLast: Point2 | undefined;

  /** Since the match started. */
  private crystalSamples = 0;

  /** Furthest push towards the enemy goal, in arena units. */
  private friendlyPush = 0;

  /** Furthest push towards our goal, in arena units. */
  private enemyPush = 0;

  /** Set at match start. */
  private spawnTeams: SpawnTeams | undefined;

  /** By entity ID. */
  private spawnPositions = new Map<string, Point2>();

  private inDutyInstance = false;

  /** From InCombat (260). */
  private inGameCombat = false;

  private pullCount = 0;

  /** Set by VICTORY or FADE_OUT. */
  private raidResult: boolean | undefined;

  /** From /countdown, in seconds. */
  private countdownSeconds: number | undefined;

  /** data0 of each TEAM_RESULT (40000007), in order. */
  private ccTeamResultOrder: number[] = [];

  /** Delays the match end, since TEAM_RESULT comes after it. */
  private matchEndTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(logDir: string) {
    super();
    this.watcher = new IINACTLogWatcher(logDir, 30);
    this.setupEventHandlers();
  }

  async start() {
    await this.watcher.watch();
    console.info('[FFXIVLogHandler] Started watching IINACT logs');
  }

  async stop() {
    await this.watcher.unwatch();
    console.info('[FFXIVLogHandler] Stopped watching IINACT logs');
  }

  destroy() {
    this.watcher.unwatch();
    this.watcher.removeAllListeners();
    this.removeAllListeners();
  }

  private setupEventHandlers() {
    // ChangePrimaryPlayer
    this.watcher.on('2', (line: ACTLogLine) => this.handleChangePrimaryPlayer(line));

    // ChangeZone
    this.watcher.on('1', (line: ACTLogLine) => this.handleChangeZone(line));

    // AddCombatant
    this.watcher.on('3', (line: ACTLogLine) => this.handleAddCombatant(line));

    // ActorControl
    this.watcher.on('33', (line: ACTLogLine) => this.handleActorControl(line));

    // NetworkAbility
    this.watcher.on('21', (line: ACTLogLine) => this.handleNetworkAbility(line));

    // NetworkDeath
    this.watcher.on('25', (line: ACTLogLine) => this.handleNetworkDeath(line));

    // InCombat, IINACT only
    this.watcher.on('260', (line: ACTLogLine) => this.handleInCombat(line));

    // ChatMessage, for countdowns
    this.watcher.on('0', (line: ACTLogLine) => this.handleChatMessage(line));

    // ActorMove and ActorSetPos, for the crystal
    this.watcher.on('270', (line: ACTLogLine) => this.handleActorMove(line));
    this.watcher.on('271', (line: ACTLogLine) => this.handleActorMove(line));

    // CombatantMemory
    this.watcher.on('261', (line: ACTLogLine) => this.handleCombatantMemory(line));

    this.watcher.on('timeout', () => {
      // The log can go quiet during a manual recording.
      if (LogHandler.isActivityInProgress() && !LogHandler.isManualActivity()) {
        console.warn('[FFXIVLogHandler] Log timeout, forcing activity end');
        LogHandler.forceEndActivity();
        this.resetMatchState();
      }
    });
  }

  /** 02|timestamp|entityId|name|hash */
  private handleChangePrimaryPlayer(line: ACTLogLine) {
    this.playerEntityId = line.field(0);
    this.playerName = line.field(1);
    console.info(
      '[FFXIVLogHandler] Primary player:',
      this.playerName,
      this.playerEntityId,
    );
  }

  /** 01|timestamp|zoneId(hex)|zoneName|hash */
  private handleChangeZone(line: ACTLogLine) {
    const zoneIdHex = line.field(0);
    const zoneName = line.field(1);
    const zoneId = parseInt(zoneIdHex, 16);

    console.info(
      '[FFXIVLogHandler] Zone change:',
      zoneName,
      `(0x${zoneIdHex}=${zoneId})`,
    );

    this.currentZoneId = zoneId;
    this.currentZoneName = zoneName;

    if (isCCTerritory(zoneId)) {
      if (!this.inCCZone) {
        console.info('[FFXIVLogHandler] Entered CC zone:', zoneName);
        this.inCCZone = true;
        this.emit('cc-zone-enter', { zoneId, zoneName });
      }
      // The match starts later, but start buffering now.
      this.emit('start-buffer');
      return;
    }

    // Left the arena.
    if (this.inCCZone) {
      console.info('[FFXIVLogHandler] Left CC zone');
      this.inCCZone = false;

      if (LogHandler.isActivityInProgress() && !LogHandler.overrunning) {
        this.emit('force-end');
        this.endCCMatch(line.timestamp, false);
      }

      this.resetMatchState();
    }

    // Go by the zone, since COMMENCE is unreliable across IINACT versions and
    // some Ultimates (e.g. TOP) don't have it.
    if (this.isRaidZone()) {
      if (!this.inDutyInstance) {
        console.info(
          '[FFXIVLogHandler] Entered raid duty instance:',
          zoneName,
        );
        this.inDutyInstance = true;
        this.pullCount = 0;
        this.raidResult = undefined;
        this.emit('start-buffer');
      }
    } else if (this.inDutyInstance || this.inGameCombat) {
      console.info('[FFXIVLogHandler] Left duty instance zone');

      if (LogHandler.isActivityInProgress() && !LogHandler.overrunning) {
        this.endRaidPull(new Date(), false);
      }

      this.resetRaidState();
    }
  }

  /**
   * 03|timestamp|entityId|name|jobId(hex)|level|ownerId|worldId|worldName|
   * npcNameId|npcBaseId|currentHp|maxHp|currentMp|maxMp|?|?|posX|posY|posZ|heading|hash
   */
  private handleAddCombatant(line: ACTLogLine) {
    if (!this.inCCZone) return;

    const entityId = line.field(0);
    const name = line.field(1);
    const npcNameId = line.fieldInt(7);
    // 13 and 14 are empty.
    const posX = line.fieldFloat(15);
    const posY = line.fieldFloat(16);

    if (isTacticalCrystal(npcNameId, name)) {
      this.crystalEntityId = entityId;
      console.info('[FFXIVLogHandler] Tactical Crystal detected:', entityId);
      this.recordCrystalPosition({ x: posX, y: posY });
      return;
    }

    if (!isPlayerEntity(entityId)) return;

    const jobIdHex = line.field(2);
    const jobId = parseInt(jobIdHex, 16);
    const level = line.fieldInt(3);
    const worldName = line.field(6);

    const combatant = new Combatant(entityId);
    combatant.name = name;
    combatant.jobId = jobId;
    combatant.level = level;
    combatant.worldName = worldName;
    combatant.spawnX = posX;
    combatant.spawnY = posY;

    // Everyone is stuck in their base until the match starts.
    if (!this.matchStarted) {
      this.spawnPositions.set(entityId, { x: posX, y: posY });
    }

    if (this.spawnTeams) {
      // Joined late.
      combatant.teamId =
        this.spawnTeams.teamById.get(entityId) ??
        teamForPosition({ x: posX, y: posY }, this.spawnTeams);
    }

    if (LogHandler.activity) {
      LogHandler.activity.addCombatant(combatant);
    }

    if (!this._pendingCombatants) {
      this._pendingCombatants = new Map();
    }
    this._pendingCombatants.set(entityId, combatant);

    console.debug(
      '[FFXIVLogHandler] AddCombatant:',
      name,
      `job=0x${jobIdHex}`,
      `team=${combatant.teamId ?? '?'}`,
      `pos=(${posX}, ${posY})`,
    );
  }

  private _pendingCombatants?: Map<string, Combatant>;

  /**
   * 33|timestamp|instanceContentType|command(hex)|data0|data1|data2|data3|hash
   */
  private handleActorControl(line: ACTLogLine) {
    const commandHex = line.field(1);
    const command = parseInt(commandHex, 16);

    if (command === ActorControlType.PREPARATION) {
      const countdownSec = line.fieldHex(2);
      console.info(
        '[FFXIVLogHandler] CC preparation countdown:',
        countdownSec,
        'seconds',
      );
      this.emit('preparation', countdownSec);
    } else if (command === ActorControlType.COMMENCE) {
      if (this.inCCZone) {
        const timerSec = line.fieldHex(2);
        console.info(
          '[FFXIVLogHandler] CC match commence! Timer:',
          timerSec,
          'seconds',
        );
        this.startCCMatch(line.timestamp);
      }
      // COMMENCE isn't used for raids, see handleChangeZone.
    } else if (command === ActorControlType.MATCH_END) {
      console.info('[FFXIVLogHandler] CC match ended');
      // TEAM_RESULT comes on the next lines.
      const matchEndTimestamp = line.timestamp;
      this.matchEndTimer = setTimeout(() => {
        this.matchEndTimer = undefined;
        this.endCCMatch(matchEndTimestamp, true);
      }, 0);
    } else if (command === ActorControlType.TEAM_RESULT) {
      // Sent once per team (data0 = 0 or 1) after MATCH_END. The order may not
      // mean anything (it was 00, 01 in the one real log), so it's only logged.
      const teamIndex = line.fieldHex(2);
      this.ccTeamResultOrder.push(teamIndex);
      console.info(
        '[FFXIVLogHandler] TEAM_RESULT event',
        `data0=${teamIndex}`,
        `data1=${line.field(3)} data2=${line.field(4)} data3=${line.field(5)}`,
      );

      if (this.matchEndTimer && this.ccTeamResultOrder.length >= 2) {
        clearTimeout(this.matchEndTimer);
        this.matchEndTimer = undefined;
        this.endCCMatch(line.timestamp, true);
      }
    } else if (command === ActorControlType.VICTORY) {
      console.info('[FFXIVLogHandler] Victory detected (boss killed)');
      this.raidResult = true;
      if (LogHandler.isActivityInProgress() && this.inDutyInstance) {
        this.inGameCombat = false;
        this.endRaidPull(new Date(), true);
      }
    } else if (command === ActorControlType.FADE_OUT) {
      console.info('[FFXIVLogHandler] Fade out detected (wipe)');
      this.raidResult = false;
      if (LogHandler.isActivityInProgress() && this.inDutyInstance) {
        this.inGameCombat = false;
        this.endRaidPull(new Date(), true);
      }
    } else if (command === ActorControlType.RECOMMENCE) {
      console.info('[FFXIVLogHandler] Recommence (ready for next pull)');
      this.raidResult = undefined;
    }
  }

  /**
   * 21|timestamp|sourceId|sourceName|abilityId|abilityName|targetId|targetName|...
   * Starts a pull on the first ability used on an NPC, since ACT doesn't have
   * InCombat.
   */
  private handleNetworkAbility(line: ACTLogLine) {
    if (!this.inDutyInstance || this.inCCZone) return;
    if (this.inGameCombat || LogHandler.isActivityInProgress()) return;

    const sourceId = line.field(0);
    const targetId = line.field(4);

    if (!isPlayerEntity(sourceId)) return;
    if (!targetId || isPlayerEntity(targetId)) return;

    this.inGameCombat = true;
    this.pullCount++;
    console.info(
      '[FFXIVLogHandler] First combat action detected, pull',
      this.pullCount,
    );
    this.startRaidPull(line.timestamp);
  }

  /** 25|timestamp|targetId|targetName|sourceId|sourceName|hash */
  private handleNetworkDeath(line: ACTLogLine) {
    if (!LogHandler.activity || (!this.matchStarted && !this.inGameCombat)) return;

    const targetId = line.field(0);
    const targetName = line.field(1);
    const sourceName = line.field(3);

    if (!isPlayerEntity(targetId)) return;

    LogHandler.activity.addDeath({
      name: targetName,
      timestamp: line.timestamp,
      killerName: sourceName || undefined,
    });

    console.debug('[FFXIVLogHandler] Player death:', targetName, 'by', sourceName);
  }

  /** 27x|timestamp|entityId|heading|unk1|unk2|posX|posY|posZ|hash */
  private handleActorMove(line: ACTLogLine) {
    if (!this.crystalEntityId) return;
    if (line.field(0) !== this.crystalEntityId) return;

    this.recordCrystalPosition({
      x: line.fieldFloat(4),
      y: line.fieldFloat(5),
    });
  }

  /**
   * 261|timestamp|Change|entityId|key|value|key|value|...|hash Second source of
   * crystal positions, in case there are few 270 lines.
   */
  private handleCombatantMemory(line: ACTLogLine) {
    if (!this.crystalEntityId) return;
    if (line.field(0) !== 'Change') return;
    if (line.field(1) !== this.crystalEntityId) return;

    let x: number | undefined;
    let y: number | undefined;

    for (let i = 2; i < line.dataFieldCount; i += 2) {
      const key = line.field(i);
      if (key === 'PosX') x = line.fieldFloat(i + 1);
      else if (key === 'PosY') y = line.fieldFloat(i + 1);
    }

    if (x === undefined && y === undefined) return;

    this.recordCrystalPosition({
      x: x ?? this.crystalLast?.x ?? 0,
      y: y ?? this.crystalLast?.y ?? 0,
    });
  }

  /** Ignored before the match starts. */
  private recordCrystalPosition(p: Point2) {
    this.crystalLast = p;
    if (!this.matchStarted || !this.spawnTeams) return;

    this.crystalSamples++;
    const progress = crystalProgressAlongLane(p, this.spawnTeams);
    if (progress > this.friendlyPush) this.friendlyPush = progress;
    if (-progress > this.enemyPush) this.enemyPush = -progress;
  }

  /**
   * 00|timestamp|chatCode|sender|message|hash The first countdown message
   * (0139) has the full time: "Battle commencing in 16 seconds!
   * (PlayerNameServer)" Later ones (0039) are at 10, 5 and "Engage!".
   */
  private handleChatMessage(line: ACTLogLine) {
    if (!this.inDutyInstance || this.inCCZone) return;

    const message = line.field(2);
    const match = message.match(/^Battle commencing in (\d+) seconds!/);

    if (match) {
      const seconds = parseInt(match[1], 10);

      // Keep the first one, it's the longest.
      if (this.countdownSeconds === undefined) {
        this.countdownSeconds = seconds;
        console.info(
          '[FFXIVLogHandler] Countdown detected:',
          seconds,
          'seconds',
        );
      }
    }
  }

  /**
   * The team that pushed the crystal furthest wins, same as the game's rule on
   * a timeout.
   */
  private determineCCResult(): { result: boolean; source: string } {
    if (!this.spawnTeams) {
      console.warn(
        '[FFXIVLogHandler] Cannot determine result: teams unknown.',
        `playerEntityId=${this.playerEntityId}`,
        `spawnPositions=${this.spawnPositions.size}`,
      );
      return { result: false, source: 'unknown' };
    }

    if (this.crystalSamples > 0) {
      const playerWon = this.friendlyPush >= this.enemyPush;
      console.info(
        '[FFXIVLogHandler] Match result (crystal push):',
        `ours=${this.friendlyPush.toFixed(2)}`,
        `theirs=${this.enemyPush.toFixed(2)}`,
        `samples=${this.crystalSamples}`,
        `result=${playerWon ? 'WIN' : 'LOSS'}`,
      );

      if (this.ccTeamResultOrder.length > 0) {
        console.info(
          '[FFXIVLogHandler] TEAM_RESULT order for this match:',
          this.ccTeamResultOrder.join(','),
        );
      }

      return { result: playerWon, source: 'crystal' };
    }

    if (this.ccTeamResultOrder.length > 0) {
      console.warn(
        '[FFXIVLogHandler] No crystal samples; falling back to TEAM_RESULT',
        'order heuristic, which is unverified:',
        this.ccTeamResultOrder.join(','),
      );
      // We don't know which team is ours, so don't guess.
      return { result: false, source: 'team-result-unresolved' };
    }

    console.warn(
      '[FFXIVLogHandler] Cannot determine result: no crystal samples and no TEAM_RESULT.',
    );
    return { result: false, source: 'unknown' };
  }

  /** Savage or Ultimate */
  private isRaidZone(): boolean {
    if (!this.currentZoneName) return false;
    return (
      this.currentZoneName.endsWith('(Savage)') ||
      this.currentZoneName.endsWith('(Ultimate)')
    );
  }

  /** 260|timestamp|inACTCombat|inGameCombat|isACTChanged|isGameChanged|hash */
  private handleInCombat(line: ACTLogLine) {
    if (!this.inDutyInstance || this.inCCZone) return;

    // The two flags change at different times. Only the game's own combat state
    // matters.
    const isGameChanged = line.field(3) === '1';
    if (!isGameChanged) return;

    const inGameCombat = line.field(1) === '1';

    if (inGameCombat && !this.inGameCombat) {
      // The pull may have been started by NetworkAbility already.
      this.inGameCombat = true;
      if (!LogHandler.isActivityInProgress()) {
        this.pullCount++;
        console.info(
          '[FFXIVLogHandler] Combat started (InCombat), pull',
          this.pullCount,
        );
        this.startRaidPull(line.timestamp);
      }
    } else if (!inGameCombat && this.inGameCombat) {
      // The pull may have been ended by VICTORY or FADE_OUT already.
      this.inGameCombat = false;
      if (LogHandler.isActivityInProgress()) {
        console.info('[FFXIVLogHandler] Combat ended (InCombat)');
        this.endRaidPull(new Date(), true);
      }
    }
  }

  private async startRaidPull(_timestamp: Date) {
    if (LogHandler.isActivityInProgress()) {
      console.warn('[FFXIVLogHandler] Pull start but activity already in progress');
      return;
    }

    const now = new Date();
    const bufferSeconds = this.countdownSeconds ?? 5;
    this.countdownSeconds = undefined;

    const encounter = new RaidEncounter(
      now,
      this.currentZoneId!,
      this.currentZoneName || 'Unknown',
      this.pullCount,
      bufferSeconds,
    );

    if (this.playerEntityId) {
      encounter.playerEntityId = this.playerEntityId;
    }

    console.info(
      '[FFXIVLogHandler] Starting pull with',
      bufferSeconds,
      'second pre-pull buffer',
    );

    await LogHandler.startActivity(encounter);
    this.emit('activity-start', encounter);
  }

  private async endRaidPull(timestamp: Date, normal: boolean) {
    if (!LogHandler.activity) {
      console.warn('[FFXIVLogHandler] endRaidPull called with no active activity');
      return;
    }

    if (LogHandler.isManualActivity()) {
      // Manual recordings are only stopped by the user.
      console.info('[FFXIVLogHandler] Pull ended during a manual recording');
      this.raidResult = undefined;
      return;
    }

    const result = this.raidResult ?? false;
    LogHandler.activity.end(timestamp, result);

    const metadata = LogHandler.activity.getMetadata();
    console.info(
      '[FFXIVLogHandler] Pull ended.',
      `Duration: ${metadata.duration.toFixed(1)}s`,
      `Result: ${result ? 'KILL' : 'WIPE'}`,
      `Deaths: ${metadata.deaths?.length ?? 0}`,
    );

    this.emit('activity-end', LogHandler.activity);

    if (!normal) {
      // No overrun, stop right away.
      LogHandler.activity.overrun = 0;
    }

    await LogHandler.endActivity();

    this.raidResult = undefined;
  }

  private resetRaidState() {
    this.inDutyInstance = false;
    this.inGameCombat = false;
    this.pullCount = 0;
    this.raidResult = undefined;
    this.countdownSeconds = undefined;
  }

  private async startCCMatch(timestamp: Date) {
    if (!this.currentZoneId || !isCCTerritory(this.currentZoneId)) {
      console.warn(
        '[FFXIVLogHandler] Commence received but not in a CC zone',
      );
      return;
    }

    if (this.matchStarted) {
      console.warn('[FFXIVLogHandler] Commence received but match already started');
      return;
    }

    const match = new CCMatch(timestamp, this.currentZoneId);

    if (this.playerEntityId) {
      match.playerEntityId = this.playerEntityId;
    }

    this.spawnTeams = assignTeamsBySpawn(
      this.spawnPositions,
      this.playerEntityId,
    );

    if (this.spawnTeams) {
      const t = this.spawnTeams;
      console.info(
        '[FFXIVLogHandler] Spawn teams:',
        `friendly=(${t.friendlyCentroid.x.toFixed(1)}, ${t.friendlyCentroid.y.toFixed(1)})`,
        `enemy=(${t.enemyCentroid.x.toFixed(1)}, ${t.enemyCentroid.y.toFixed(1)})`,
        `players=${t.teamById.size}`,
      );
    } else {
      console.warn(
        '[FFXIVLogHandler] Could not derive teams from spawn positions',
        `player=${this.playerEntityId}`,
        `positions=${this.spawnPositions.size}`,
      );
    }

    if (this._pendingCombatants) {
      for (const combatant of this._pendingCombatants.values()) {
        if (this.spawnTeams) {
          combatant.teamId = this.spawnTeams.teamById.get(combatant.entityId);
        }
        match.addCombatant(combatant);
      }
    }

    // Set before awaiting, so crystal positions right after COMMENCE count.
    this.matchStarted = true;
    this.friendlyPush = 0;
    this.enemyPush = 0;
    this.crystalSamples = 0;

    if (LogHandler.isManualActivity()) {
      // Starting the match would replace the manual recording, which already
      // covers it.
      console.info('[FFXIVLogHandler] Match started during a manual recording');
      return;
    }

    await LogHandler.startActivity(match);
    this.emit('activity-start', match);
  }

  private async endCCMatch(timestamp: Date, normal: boolean) {
    if (!LogHandler.activity) {
      console.warn('[FFXIVLogHandler] endCCMatch called with no active activity');
      return;
    }

    if (LogHandler.isManualActivity()) {
      // Manual recordings are only stopped by the user.
      console.info('[FFXIVLogHandler] Match ended during a manual recording');
      this.matchStarted = false;
      return;
    }

    const { result, source } = this.determineCCResult();
    LogHandler.activity.end(timestamp, result);
    if (LogHandler.activity instanceof CCMatch) {
      LogHandler.activity.resultSource = source;
    }

    const metadata = LogHandler.activity.getMetadata();
    console.info(
      '[FFXIVLogHandler] Match ended.',
      `Duration: ${metadata.duration.toFixed(1)}s`,
      `Result: ${result ? 'WIN' : 'LOSS'} (${source})`,
      `Deaths: ${metadata.deaths?.length ?? 0}`,
      `Combatants: ${metadata.combatants.length}`,
    );

    this.emit('activity-end', LogHandler.activity);

    if (!normal) {
      // No overrun, stop right away.
      LogHandler.activity.overrun = 0;
    }

    await LogHandler.endActivity();
    this.matchStarted = false;
  }

  private resetMatchState() {
    this.matchStarted = false;
    this._pendingCombatants = undefined;
    this.crystalEntityId = undefined;
    this.crystalLast = undefined;
    this.crystalSamples = 0;
    this.friendlyPush = 0;
    this.enemyPush = 0;
    this.spawnTeams = undefined;
    this.spawnPositions = new Map();
    this.ccTeamResultOrder = [];
    if (this.matchEndTimer) {
      clearTimeout(this.matchEndTimer);
      this.matchEndTimer = undefined;
    }
    this.resetRaidState();
  }

  /** For tests. */
  public feedLine(line: string) {
    this.watcher.handleLogLine(line);
  }
}
