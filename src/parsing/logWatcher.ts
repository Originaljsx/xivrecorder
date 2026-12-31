/**
 * Detects CC matches and raid pulls in the IINACT log.
 *
 * A CC match is between two ActorControl lines in a CC arena. The result comes
 * from how far each team pushed the crystal, which is also the game's rule on a
 * timeout. PvpStats replaces it later if it can.
 *
 * In Savage and Ultimate raids, a pull is from entering to leaving combat. ACT
 * doesn't log that, so the first ability on an enemy starts a pull too.
 */
import { splitLine, type LogLine } from './logLine';
import type { Outcome } from '../main/activity';
import { arenas } from '../main/constants';
import {
  endActivity,
  forceEndActivity,
  isManual,
  startActivity,
} from '../main/recording';
import { state } from '../main/status';
import type { RawCombatant } from '../main/types';
import { VideoCategory } from '../types/VideoCategory';
import { readLog } from './logReader';
import {
  crystalProgress,
  findTeams,
  teamAt,
  type Point,
  type Teams,
} from './teams';

type Arena = {
  kind: 'arena';
  id: number;
  name: string;
  custom: boolean;
  started: boolean;
  players: Map<string, RawCombatant>;
  /** Before the start, when everyone is in their base. */
  spawns: Map<string, Point>;
  teams?: Teams;
  crystalId?: string;
  crystal?: Point;
  /** Furthest pushes since the start, once the crystal moved. */
  pushes?: { ours: number; theirs: number };
};

type Raid = {
  kind: 'raid';
  id: number;
  name: string;
  pulls: number;
  inCombat: boolean;
  /** From /countdown. */
  countdown?: number;
  /** Known before the pull ends. */
  won?: boolean;
};

type Zone = Arena | Raid | { kind: 'other' };

const enterZone = (id: number, name: string): Zone => {
  const arena = arenas[id];
  if (arena) {
    return {
      kind: 'arena',
      id,
      ...arena,
      started: false,
      players: new Map(),
      spawns: new Map(),
    };
  }
  return /\((Savage|Ultimate)\)$/.test(name)
    ? { kind: 'raid', id, name, pulls: 0, inCombat: false }
    : { kind: 'other' };
};

const isPlayer = (id: string) => /^10.{6}$/.test(id);

const TACTICAL_CRYSTAL = '11350';

/** ActorControl commands. */
const Command = {
  Commence: '40000001',
  MatchEnd: '40000002',
  Victory: '40000003',
  FadeOut: '40000005',
  Recommence: '40000006',
};

const end = (outcome: Outcome) => {
  // Manual recordings are only stopped by the user.
  if (!isManual()) void endActivity(outcome);
};

const cutShort = (outcome: Outcome) => {
  if (!isManual()) void forceEndActivity(outcome);
};

const matchResult = ({ pushes }: Arena): Omit<Outcome, 'end'> =>
  pushes
    ? { result: pushes.ours >= pushes.theirs, resultSource: 'crystal' }
    : { result: false, resultSource: 'unknown' };

const startMatch = (arena: Arena, start: Date, playerId?: string) => {
  if (arena.started) return;
  const teams = findTeams(arena.spawns, playerId);
  arena.started = true;
  arena.teams = teams;
  arena.pushes = undefined;
  for (const [id, p] of arena.players) p._teamId = teams?.byId.get(id);
  if (isManual()) return;
  void startActivity({
    category: VideoCategory.CrystallineConflict,
    zoneID: arena.id,
    zoneName: arena.name,
    custom: arena.custom,
    start,
    // To capture the results screen.
    overrun: 6,
    lead: 0,
    playerId,
    combatants: arena.players,
    deaths: [],
  });
};

const moveCrystal = (arena: Arena, to: Partial<Point>) => {
  const crystal = { x: 0, y: 0, ...arena.crystal, ...to };
  arena.crystal = crystal;
  if (!arena.started || !arena.teams) return;
  const progress = crystalProgress(crystal, arena.teams);
  const { ours, theirs } = arena.pushes ?? { ours: 0, theirs: 0 };
  arena.pushes = {
    ours: Math.max(ours, progress),
    theirs: Math.max(theirs, -progress),
  };
};

const addCombatant = (arena: Arena, f: LogLine) => {
  const [, , id, name, job, level, , , world, npcNameId] = f;
  const at = { x: Number(f[17]), y: Number(f[18]) };
  if (npcNameId === TACTICAL_CRYSTAL || name === 'Tactical Crystal') {
    arena.crystalId = id;
    moveCrystal(arena, at);
    return;
  }
  if (!isPlayer(id)) return;
  if (!arena.started) arena.spawns.set(id, at);
  const { teams } = arena;
  arena.players.set(id, {
    _entityId: id,
    _name: name,
    _jobId: parseInt(job, 16),
    _level: Number(level),
    _worldName: world,
    _teamId: teams && (teams.byId.get(id) ?? teamAt(at, teams)),
  });
};

const startPull = (raid: Raid, playerId?: string) => {
  raid.inCombat = true;
  if (state.activity) return;
  raid.pulls++;
  void startActivity({
    category: VideoCategory.Raids,
    zoneID: raid.id,
    zoneName: raid.name,
    pull: raid.pulls,
    start: new Date(),
    overrun: 2,
    lead: raid.countdown ?? 5,
    playerId,
    combatants: new Map(),
    deaths: [],
  });
  raid.countdown = undefined;
};

const endPull = (raid: Raid) => {
  raid.inCombat = false;
  if (!state.activity) return;
  end({ end: new Date(), result: raid.won ?? false });
  raid.won = undefined;
};

/** CombatantMemory has the changed fields as key, value, key, value... */
const changedPosition = (fields: LogLine): Partial<Point> => {
  const valueOf = (key: string) => {
    const i = fields.indexOf(key, 4);
    return i < 0 ? undefined : Number(fields[i + 1]);
  };
  const [x, y] = [valueOf('PosX'), valueOf('PosY')];
  return { ...(x !== undefined && { x }), ...(y !== undefined && { y }) };
};

/** `onEnter` is called when entering an arena or raid. */
export const createLogHandler = (onEnter: () => void) => {
  let playerId: string | undefined;
  let zone: Zone = { kind: 'other' };

  const changeZone = (id: number, name: string, time: Date) => {
    // The same arena again is a reconnect.
    if (zone.kind !== 'other' && zone.id === id) return;
    if (zone.kind === 'arena') cutShort({ end: time, ...matchResult(zone) });
    if (zone.kind === 'raid') {
      cutShort({ end: new Date(), result: zone.won ?? false });
    }
    zone = enterZone(id, name);
    console.info('[LogWatcher] Zone', name, id, zone.kind);
    if (zone.kind !== 'other') onEnter();
  };

  const arenaLine = (arena: Arena, f: LogLine, time: Date) => {
    switch (f[0]) {
      case '03': // AddCombatant
        addCombatant(arena, f);
        break;
      case '33': // ActorControl
        if (f[3] === Command.Commence) startMatch(arena, time, playerId);
        if (f[3] === Command.MatchEnd) {
          end({ end: time, ...matchResult(arena) });
          arena.started = false;
        }
        break;
      case '270': // ActorMove
      case '271': // ActorSetPos
        if (f[2] !== arena.crystalId) break;
        moveCrystal(arena, { x: Number(f[6]), y: Number(f[7]) });
        break;
      case '261': // CombatantMemory
        if (f[2] !== 'Change' || f[3] !== arena.crystalId) break;
        moveCrystal(arena, changedPosition(f));
        break;
    }
  };

  const raidLine = (raid: Raid, f: LogLine) => {
    switch (f[0]) {
      case '00': {
        // Chat. The first message has the full countdown.
        const [, seconds] =
          /^Battle commencing in (\d+) seconds!/.exec(f[4]) ?? [];
        if (seconds) raid.countdown ??= Number(seconds);
        break;
      }
      case '21': // NetworkAbility
        if (raid.inCombat || state.activity) break;
        if (isPlayer(f[2]) && f[6] && !isPlayer(f[6]))
          startPull(raid, playerId);
        break;
      case '33': // ActorControl
        if (f[3] === Command.Recommence) raid.won = undefined;
        if (f[3] !== Command.Victory && f[3] !== Command.FadeOut) break;
        raid.won = f[3] === Command.Victory;
        if (state.activity) endPull(raid);
        break;
      case '260': {
        // InCombat. Only in IINACT.
        const changed = f[5] === '1';
        const inCombat = f[3] === '1';
        if (!changed || inCombat === raid.inCombat) break;
        if (inCombat) startPull(raid, playerId);
        else endPull(raid);
        break;
      }
    }
  };

  const onLine = (line: string) => {
    const f = splitLine(line);
    const time = new Date(f[1]);
    if (f[0] === '02') playerId = f[2];
    if (f[0] === '01') changeZone(parseInt(f[2], 16), f[3], time);
    if (f[0] === '25' && isPlayer(f[2])) {
      const [, , , name, , killer] = f;
      state.activity?.deaths.push({
        name,
        timestamp: time,
        killerName: killer || undefined,
      });
    }
    if (zone.kind === 'arena') arenaLine(zone, f, time);
    if (zone.kind === 'raid') raidLine(zone, f);
  };

  const onQuiet = () => {
    console.warn('[LogWatcher] No lines for a while');
    cutShort({ end: new Date(), result: false });
  };

  return { onLine, onQuiet };
};

/** Returns a function that stops it. */
export const watchLog = (dir: string, onEnter: () => void) => {
  const { onLine, onQuiet } = createLogHandler(onEnter);
  const reading = readLog(dir, onLine, onQuiet);
  return async () => (await reading)();
};
