/** The timeline the plugin keeps, made from the log. */
import {
  checkpointProgress,
  crystalProgress,
  LIMIT_BREAKS,
  WORLDS,
  type AbilityTotals,
  type LogMatch,
  type Replay,
  type ReplayEvent,
  type TeamName,
} from 'pvp-log';
import type {
  ActionSummary,
  ActionSums,
  Kill,
  LimitBreakUse,
  MatchTimeline,
  PlayerState,
  ProgressPoint,
} from '../types';

const IMPACT_MS = 8000;
/** What the game says a medicine kit heals, also at full health. */
const KIT_HEAL = 30_000;
/** Their second hit is an action of its own. */
const SECOND_HIT: Partial<Record<number, number>> = {
  29498: 29499, // Sky Shatter
  29131: 29469, // Terminal Trigger
};
const KEY_CASTS = {
  recuperate: 29711,
  guard: 29054,
  purify: 29056,
  elixir: 29055,
  sprint: 29057,
};

/** These belong to the limit break before them. */
const FOLLOW_UPS = new Set([29267, 29469, 29499]);
/** Its healing also lists the warrior as a target. */
const PRIMAL_SCREAM = 29083;

type Used = Extract<ReplayEvent, { k: 'a' }>;

/** The last [t, ...] group at or before `t`. */
const lastAt = (flat: number[], size: number, t: number) => {
  let i = flat.length - size;
  while (i > 0 && (flat[i] ?? 0) > t) i -= size;
  return flat.slice(i, i + size);
};

const stateOf = (
  { actors }: Replay,
  /** Of this actor. */
  events: ReplayEvent[],
  actor: number,
  t: number,
): PlayerState => {
  const { vit = [], shield = [] } = actors[actor] ?? {};
  const [, hp = 0, maxHp = 0, mp = 0] = lastAt(vit, 4, t);
  const [since = Infinity, percent = 0] = lastAt(shield, 2, t);
  const statuses = new Map<number, number>();
  for (const e of events) {
    if (e.t > t) break;
    if (e.k === 'r') statuses.delete(e.id);
    if (e.k !== 's') continue;
    if (e.d > 0 && e.d < 3600 && e.t + e.d * 1000 < t) statuses.delete(e.id);
    else statuses.set(e.id, e.c ?? 0);
  }
  return {
    hp,
    maxHp,
    mp,
    maxMp: 10_000,
    shield: since <= t ? percent : 0,
    statuses: [...statuses],
  };
};

/** The furthest each team has been. */
const furthest = (points: ProgressPoint[], sign: 1 | -1) => {
  let best = 0;
  return points.flatMap(({ t, p }, i): ProgressPoint[] => {
    if (i > 0 && p * sign <= best) return [];
    best = Math.max(best, p * sign);
    return [{ t, p: best }];
  });
};

/** One point for every 0.1%. */
const thin = (points: ProgressPoint[]) => {
  let last = NaN;
  return points.flatMap(({ t, p }): ProgressPoint[] => {
    const rounded = Math.round(p * 10) / 10;
    if (rounded === last) return [];
    last = rounded;
    return [{ t, p: rounded }];
  });
};

export const noSums = (): ActionSums => ({
  targets: 0,
  damage: 0,
  heal: 0,
  mpDrain: 0,
  mpGain: 0,
  statusHits: 0,
  statusMisses: 0,
});

export const buildTimeline = (log: LogMatch): MatchTimeline | undefined => {
  const { replay, arena, players, stats, deaths, npcs, arenaLog } = log;
  if (!replay) return undefined;
  const { t0, actors } = replay;
  const byId = new Map(players.map((p) => [p.id, p]));
  const playerAt = (index: number) => byId.get(actors[index]?.id ?? '');
  const indexOf = (id: string) => actors.findIndex((a) => a.id === id);
  const nameOf = (id: string) => byId.get(id)?.name ?? '';
  const worldOf = (id: string) => WORLDS[byId.get(id)?.worldId ?? 0] ?? '';

  const statuses = actors.map((_, i) =>
    replay.events.filter((e) => e.s === i && (e.k === 's' || e.k === 'r')),
  );
  const stateAt = (actor: number, t: number) =>
    stateOf(replay, statuses[actor] ?? [], actor, t);
  const used = replay.events.filter((e): e is Used => e.k === 'a');
  const snapshots = (indexes: number[], t: number) =>
    Object.fromEntries(
      indexes.flatMap((i) => {
        const player = playerAt(i);
        return player ? [[player.name, stateAt(i, t)]] : [];
      }),
    );
  const targetsOf = (hit: Used) => hit.g.map(([target = -1]) => target);

  const limitBreaks = used
    .filter(
      (e) =>
        e.u && LIMIT_BREAKS.has(e.id) && !FOLLOW_UPS.has(e.id) && playerAt(e.s),
    )
    .map((cast): LimitBreakUse => {
      const hitOf = (id: number | undefined) =>
        used.find(
          (e) =>
            !e.u &&
            e.id === id &&
            e.s === cast.s &&
            e.t >= cast.t &&
            e.t - cast.t <= IMPACT_MS,
        );
      const hit = hitOf(cast.id);
      const second = hit && hitOf(SECOND_HIT[cast.id]);
      const castOn = targetsOf(cast);
      const hitOn = [hit, second].flatMap((e) => (e ? targetsOf(e) : []));
      const targets = [...new Set([...castOn, ...hitOn])].filter(
        (i) => cast.id !== PRIMAL_SCREAM || i !== cast.s,
      );
      const actor = playerAt(cast.s);
      return {
        actionId: cast.id,
        timestamp: t0 + cast.t,
        actor: actor?.name ?? '',
        actorWorld: worldOf(actor?.id ?? ''),
        targets: targets.flatMap((i) => playerAt(i)?.name ?? []),
        ghosted: !hit,
        castSnapshots: snapshots([cast.s, ...castOn], cast.t),
        effectSnapshots: hit ? snapshots([cast.s, ...hitOn], hit.t) : {},
        ...(hit && { effectTimestamp: t0 + hit.t }),
      };
    });

  const kills = deaths.map(({ player, killer = '', npc, t }): Kill => {
    const victim = stateAt(indexOf(player), t - t0);
    const by = byId.get(killer);
    return {
      timestamp: t,
      victim: byId.get(player)?.name ?? '',
      victimWorld: worldOf(player),
      victimSnapshot: { ...victim, hp: 0, mp: 0, shield: 0 },
      ...(npc && { killerNpc: npc }),
      ...(by && {
        killer: by.name,
        killerWorld: worldOf(killer),
        killerSnapshot: stateAt(indexOf(killer), t - t0),
      }),
    };
  });

  // The last move can come right after the end, but still counts.
  const moved = crystalProgress(arena, replay).map(({ t, p }) => ({
    t: Math.min(t, log.end),
    p,
  }));
  const progress = (team: TeamName) =>
    log.progress?.furthest[team] ?? furthest(moved, team === 'Astra' ? 1 : -1);
  const checkpoint = (team: TeamName) =>
    log.progress?.checkpoint[team] ??
    checkpointProgress(
      arena,
      replay,
      team === 'Astra' ? 1 : -1,
      (id) => byId.get(id)?.team === team,
    )
      .filter(({ t }) => t <= log.end)
      .map(({ t, p }) => ({ t, p: Math.round(p) }));
  const rowsOf = (abilities: AbilityTotals[]) =>
    abilities.map(
      (ability): ActionSummary => ({
        ...ability,
        on: Object.fromEntries(
          Object.entries(ability.on).map(([on, sums]) => [
            `${byId.get(on)?.name ?? ''} ${worldOf(on)}`,
            sums,
          ]),
        ),
      }),
    );
  const actions: Record<string, ActionSummary[]> = {};
  const keyCasts: MatchTimeline['keyCasts'] = {};
  for (const { id, name } of players) {
    const abilities = stats[id]?.abilities ?? [];
    const alias = `${name} ${worldOf(id)}`;
    const casts = (action: number) =>
      abilities
        .filter((a) => !a.isStatus && a.id === action)
        .reduce((sum, a) => sum + a.casts, 0);
    const medkits = (arenaLog.pickups ?? []).filter(
      (p) => p.player === id,
    ).length;
    const rows = rowsOf(abilities);
    if (medkits) {
      rows.push({
        ...noSums(),
        id: 0,
        isMedkit: true,
        casts: medkits,
        heal: medkits * KIT_HEAL,
        on: {},
      });
    }
    actions[alias] = rows;
    keyCasts[alias] = {
      medkits,
      recuperate: casts(KEY_CASTS.recuperate),
      guard: casts(KEY_CASTS.guard),
      purify: casts(KEY_CASTS.purify),
      elixir: casts(KEY_CASTS.elixir),
      sprint: casts(KEY_CASTS.sprint),
      limitBreaks: limitBreaks.filter((lb) => lb.actor === name).length,
    };
  }

  return {
    limitBreaks,
    kills,
    npcActions: Object.fromEntries(
      Object.entries(npcs).map(([id, abilities]) => [id, rowsOf(abilities)]),
    ),
    mapEvents: arenaLog.specials.map((timestamp) => ({
      timestamp,
      type: 'SpecialEvent',
    })),
    pickups: arenaLog.pickups?.map(({ t, player, x, y }) => ({
      timestamp: t,
      player: nameOf(player),
      playerWorld: worldOf(player),
      x,
      z: y,
    })),
    arenaEvents: arenaLog.events.map(({ t, players: on, ...event }) => ({
      ...event,
      timestamp: t,
      players: on.map(nameOf),
    })),
    markers: arenaLog.markers.map(({ y, player, ...marker }) => ({
      ...marker,
      z: y,
      ...(player && { player: nameOf(player) }),
    })),
    crystalPosition: thin(moved),
    teamProgress: {
      Astra: thin(progress('Astra')),
      Umbra: thin(progress('Umbra')),
    },
    teamMidProgress: { Astra: checkpoint('Astra'), Umbra: checkpoint('Umbra') },
    keyCasts,
    actions,
  };
};
