/**
 * Finds Crystalline Conflict matches in ACT's log and reads everything the log
 * has about them.
 */
import { ActionTracker, type KeyAction, type MitigationStat } from './actions';
import { ArenaTracker, type ArenaLog } from './arena';
import {
  crystalOf,
  crystalPercent,
  isWholeWay,
  withoutCrystal,
} from './crystal';
import { arenaOf, matchTypeOf, type Arena, type MatchType } from './data';
import { DEATH_LINE_MS, DeathTracker, type Death } from './deaths';
import { HealTracker, type HealingStat } from './healing';
import { splitLine, type LogLine } from './line';
import { ReplayBuilder } from './replay';
import { ShieldTracker, type ShieldStat } from './shields';
import { findTeams, type Point } from './teams';
import { TotalsTracker, type AbilityTotals, type Scores } from './totals';
import { MATCH_END, MATCH_START, isPlayer, type Amounts } from './tracker';
import type { Replay } from './types';
import { UseTracker, type AbilityUses } from './uses';

export type TeamName = 'Astra' | 'Umbra';

type LogPlayer = {
  /** Entity ID, like "1006007A". The same as in the stats. */
  id: string;
  name: string;
  worldId: number;
  /** ClassJob ID. */
  job: number;
  team: TeamName;
};

export type PlayerStats = {
  shields?: ShieldStat;
  mitigated?: MitigationStat;
  amplified?: { total: number; by: Amounts };
  healed?: HealingStat;
  uses?: AbilityUses;
  /** Added up from the log, so not always what the game shows. */
  scores?: Scores & { hpRestored: number };
  abilities?: AbilityTotals[];
};

type Progress = Record<TeamName, { t: number; p: number }[]>;

/** How far the teams were, as the game says it. Epoch ms and percent. */
type GameProgress = { furthest: Progress; checkpoint: Progress };

export type LogMatch = {
  arena: Arena;
  custom: boolean;
  /** Missing if the game has a new one. */
  type?: MatchType;
  territory: number;
  /** Epoch ms, on the server's clock. */
  entered: number;
  start: number;
  end: number;
  /** Missing if the log doesn't say who is playing. */
  localPlayer?: string;
  /** What the local player got for it. Missing for custom matches. */
  won?: boolean;
  /** Who got the crystal all the way. */
  goal?: TeamName;
  players: LogPlayer[];
  /** By player ID. */
  stats: Record<string, PlayerStats>;
  /** By BNpcName ID. What the arena did. */
  npcs: Record<string, AbilityTotals[]>;
  deaths: Death[];
  keyActions: KeyAction[];
  arenaLog: ArenaLog;
  replay: Replay | null;
  /** Not in the log. */
  progress?: GameProgress;
};

/** "2026-12-12T01:31:53.3800000-05:00" -> epoch ms */
export const timeOf = (text: string) =>
  Date.parse(text.slice(0, 23) + text.slice(27));

/** Many lines in a row have the same time. */
let latest = { text: '', time: NaN };
const timeOfNext = (text: string) => {
  if (text !== latest.text) latest = { text, time: timeOf(text) };
  return latest.time;
};

/** The log has a knockout this long after the last hit, also past the end. */
const LATE_MS = 3000;
/** The crystal's last move can come this long after the end. */
const LAST_MOVE_MS = 1000;

/** The crystal uses it when it gets to a goal. */
const GOAL = '7034';
const AT_GOAL = 95;

/** The Series EXP, in any language: 900 for a win and 700 for a loss. */
const WON = /(?<!\d[.,\s]?)(900|700)(?![.,\s]?\d)/;
/** It can come a bit before the match ends. */
const REWARD_MS = 5000;

type Seen = { name: string; worldId: number; job: number; spawn?: Point };

/**
 * One visit to an arena. The lines are kept until the match starts, as the
 * trackers need the time of the start.
 */
class Visit {
  private players = new Map<string, Seen>();

  private waiting: [LogLine, number][] = [];

  private trackers?: ReturnType<typeof createTrackers>;

  private type?: MatchType;

  private start?: number;

  private end?: number;

  private goal?: TeamName;

  private reward?: { t: number; won: boolean };

  constructor(
    private entered: number,
    private territory: number,
    private place: NonNullable<ReturnType<typeof arenaOf>>,
    private localPlayer: string | undefined,
  ) {}

  /**
   * The same arena again, without anything in between, is the same match after a
   * disconnect.
   */
  continuesIn(territory: number) {
    return (
      territory === this.territory &&
      this.start !== undefined &&
      this.end === undefined
    );
  }

  add(f: LogLine, t: number): LogMatch | undefined {
    if (f[0] === '00') this.rewarded(f, t);
    if (this.end !== undefined) {
      if (t > this.end + LATE_MS) return this.finish();
      this.ended(f, t, this.end);
      return undefined;
    }
    if (f[0] === '02') this.localPlayer = f[2];
    if (f[0] === '03') this.joined(f);
    if (f[0] === '33' && f[3] === MATCH_START) {
      // Again after a disconnect.
      if (this.trackers) return undefined;
      this.start = t;
      // 8003, then the InstanceContent ID.
      this.type = matchTypeOf(parseInt(f[2].slice(4), 16));
      this.trackers = createTrackers(t);
      for (const [line, at] of this.waiting) this.trackers.add(line, at);
      this.waiting = [];
    }
    if (!this.trackers) {
      this.waiting.push([f, t]);
      return undefined;
    }
    this.trackers.add(f, t);
    if (f[0] === '33' && f[3] === MATCH_END) this.end = t;
    return undefined;
  }

  /** What still counts after the end. */
  private ended(f: LogLine, t: number, end: number) {
    if (f[0] === '25') this.trackers?.late(f, t, end);
    if (f[0] === '37') this.trackers?.landedLate(f);
    if (t > end + LAST_MOVE_MS) return;
    this.trackers?.lastMove(f, t);
    if (f[0] === '21' && f[4] === GOAL && f[2] === f[6]) this.scored(f);
  }

  private scored(f: LogLine) {
    const at = { x: Number(f[40]), y: Number(f[41]) };
    const percent = crystalPercent(this.place.arena, at);
    if (Math.abs(percent) > AT_GOAL)
      this.goal = percent > 0 ? 'Astra' : 'Umbra';
  }

  private rewarded(f: LogLine, t: number) {
    const isReward = f[2] === '0040' || f[2] === '0840';
    if (!isReward) return;
    // Japanese can have wide digits.
    const amount = WON.exec(f[4].normalize('NFKC'))?.[1];
    if (amount) this.reward = { t, won: amount === '900' };
  }

  private joined(f: LogLine) {
    if (!isPlayer(f[2])) return;
    const known = this.players.get(f[2]);
    const spawn = this.start
      ? undefined
      : { x: Number(f[17]), y: Number(f[18]) };
    this.players.set(f[2], {
      name: f[3],
      job: parseInt(f[4], 16),
      worldId: parseInt(f[7], 16),
      spawn: known?.spawn ?? spawn,
    });
  }

  /** Astra always starts further west. */
  private teams() {
    const spawns = new Map<string, Point>();
    this.players.forEach(({ spawn }, id) => {
      if (spawn) spawns.set(id, spawn);
    });
    const anyone = this.localPlayer ?? [...spawns.keys()][0];
    const found = findTeams(spawns, anyone);
    if (!found) return () => 'Astra' as const;
    const [near, far]: [TeamName, TeamName] =
      found.ours.x < found.theirs.x ? ['Astra', 'Umbra'] : ['Umbra', 'Astra'];
    const sizeOfNear = [...found.byId.values()].filter((n) => n === 1).length;
    const smaller = sizeOfNear < spawns.size - sizeOfNear ? near : far;
    return (id: string) => {
      const side = found.byId.get(id);
      // Joined after the start.
      if (!side) return smaller;
      return side === 1 ? near : far;
    };
  }

  /** Nothing if it hasn't ended. */
  finish(): LogMatch | undefined {
    const { end } = this;
    if (!this.trackers || this.start === undefined || end === undefined)
      return undefined;
    const teamOf = this.teams();
    const { replay, hasCrystal, ...results } = this.trackers.results(end);
    const { reward } = this;
    const isRewarded = reward && Math.abs(reward.t - end) < REWARD_MS;
    const { arena } = this.place;
    const isKnown =
      replay && hasCrystal && isWholeWay(arena, crystalOf(replay));
    return {
      ...this.place,
      type: this.type,
      territory: this.territory,
      entered: this.entered,
      start: this.start,
      end,
      localPlayer: this.localPlayer,
      ...(isRewarded && { won: reward.won }),
      ...(this.goal && { goal: this.goal }),
      players: [...this.players].map(([id, { name, job, worldId }]) => ({
        id,
        name,
        job,
        worldId,
        team: teamOf(id),
      })),
      ...results,
      replay: replay && !isKnown ? withoutCrystal(replay) : replay,
    };
  }
}

const createTrackers = (start: number) => {
  const shields = new ShieldTracker(start);
  const actions = new ActionTracker(start);
  const healing = new HealTracker(start);
  const uses = new UseTracker(start);
  const totals = new TotalsTracker(start);
  const deaths = new DeathTracker(start, (player) => totals.creditOf(player));
  const arena = new ArenaTracker(start);
  const replay = new ReplayBuilder(start);
  shields.onAbsorbed = (owner, hp, t) => actions.absorbed(owner, hp, t);
  // Actions run before the shields, so a hit sees the statuses from when it
  // landed.
  // The totals run before the deaths, which need to know who gets the credit.
  const trackers = [
    actions,
    shields,
    healing,
    uses,
    totals,
    deaths,
    arena,
    replay,
  ];

  /**
   * The line of a knockout can come after the end. It only counts if they were
   * out by then.
   */
  const late = (f: LogLine, t: number, end: number) => {
    if (!deaths.waiting.has(f[2]) && t - DEATH_LINE_MS > end) return;
    totals.late(f, t);
    deaths.add(f, t);
  };

  const results = (end: number) => {
    // Right before the end, the log doesn't always have a line for it.
    for (const [player, t] of [...deaths.waiting])
      if (end - t < LATE_MS)
        late(splitLine(`25||${player}`), t + DEATH_LINE_MS, end);
    const by = {
      shields: shields.result(),
      mitigated: actions.mitigated(),
      amplified: actions.amplified(),
      healed: healing.healed(),
      uses: uses.result(),
      totals: totals.result(),
    };
    const stats: Record<string, PlayerStats> = {};
    const npcs: Record<string, AbilityTotals[]> = {};
    for (const id of new Set(Object.values(by).flatMap(Object.keys))) {
      const { scores, abilities } = by.totals[id] ?? {};
      if (!isPlayer(id)) {
        if (abilities?.length) npcs[id] = abilities;
        continue;
      }
      stats[id] = {
        shields: by.shields[id],
        mitigated: by.mitigated[id],
        amplified: by.amplified[id],
        healed: by.healed[id],
        uses: by.uses[id],
        scores: scores && {
          ...scores,
          hpRestored: by.healed[id]?.total ?? 0,
        },
        abilities,
      };
    }
    const built = replay.build();
    return {
      stats,
      npcs,
      deaths: deaths.result().map((d) => ({ ...d, t: Math.min(d.t, end) })),
      keyActions: actions.keyActions(),
      arenaLog: arena.result(built),
      replay: built,
      hasCrystal: replay.hasCrystal,
    };
  };
  return {
    add: (f: LogLine, t: number) => trackers.forEach((x) => x.add(f, t)),
    late,
    landedLate: (f: LogLine) => totals.landedLate(f),
    lastMove: (f: LogLine, t: number) => replay.lastMove(f, t),
    results,
  };
};

/**
 * Feed it the log line by line. It gives back each match a few seconds after
 * it ends.
 */
export class MatchReader {
  private visit?: Visit;

  private localPlayer?: string;

  /** True from entering an arena until the match ends. */
  get inMatch() {
    return this.visit !== undefined;
  }

  add(line: string): LogMatch | undefined {
    const zoned = line.startsWith('01|');
    if (!zoned && !this.visit && !line.startsWith('02|')) return undefined;
    const f = splitLine(line);
    const t = timeOfNext(f[1]);
    if (Number.isNaN(t)) return undefined;
    if (f[0] === '02') this.localPlayer = f[2];
    const territory = zoned ? parseInt(f[2], 16) : 0;
    if (zoned && this.visit?.continuesIn(territory)) return undefined;
    // Left right after the end.
    const left = zoned ? this.rest() : undefined;
    if (zoned) {
      const place = arenaOf(territory);
      this.visit = place && new Visit(t, territory, place, this.localPlayer);
    }
    const match = this.visit?.add(f, t);
    if (match) this.visit = undefined;
    return left ?? match;
  }

  /** The match that ended, if the log stops there. */
  rest(): LogMatch | undefined {
    const match = this.visit?.finish();
    if (match) this.visit = undefined;
    return match;
  }
}
