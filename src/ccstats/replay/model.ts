/** Turns a raw replay (src/main/Replay.ts) into what the views draw. */
import { t as tr } from '../lang';
import { getAction, getStatus } from '../stats/gameData';
import type {
  Replay,
  ReplayActor,
  ReplayEvent,
  Match,
  MatchTimeline,
  TeamName,
} from '../types';
import {
  getJob,
  isLocal,
  jobOrder,
  matchPlayers,
  teamColor,
} from '../stats/match';
import { arenaOf, type Arena } from './arena';
import { hasIcon } from './icons';
import { kitsOf, type Kit } from './kits';
import {
  limitCirclesOf,
  limitUsesOf,
  type LimitCircle,
  type LimitUse,
} from './limitBreaks';
import { rowAt, spansAt, type Span } from './track';

/** By ClassJob id, for players missing from the match. */
const CLASS_JOBS: Partial<Record<number, string>> = {
  19: 'PLD',
  20: 'MNK',
  21: 'WAR',
  22: 'DRG',
  23: 'BRD',
  24: 'WHM',
  25: 'BLM',
  27: 'SMN',
  28: 'SCH',
  30: 'NIN',
  31: 'MCH',
  32: 'DRK',
  33: 'AST',
  34: 'SAM',
  35: 'RDM',
  37: 'GNB',
  38: 'DNC',
  39: 'RPR',
  40: 'SGE',
  41: 'VPR',
  42: 'PCT',
};

export type Status = Span & {
  id: number;
  name: string;
  /** When it would have run out. */
  until: number;
  /** Only for a few. */
  stacks: number;
};
type Cast = Span & { id: number; name: string };

type EventOf<K extends ReplayEvent['k']> = Extract<ReplayEvent, { k: K }>;

export type Actor = {
  index: number;
  track: ReplayActor;
  name: string;
  job: string | undefined;
  team: TeamName | undefined;
  color: string;
  isLocal: boolean;
  statuses: Status[];
  casts: Cast[];
  /** Target marks. */
  signs: (Span & { sign: number })[];
  /** Actions they pressed. Empty for older caches. */
  uses: { t: number; id: number }[];
  /** ms since t0 and percent, repeated. Undefined if not recorded. */
  limitGauge: number[] | undefined;
};

export type ReplayModel = {
  actors: Actor[];
  /** Own team first. */
  players: Actor[];
  crystal: Actor | undefined;
  deaths: EventOf<'d'>[];
  /** ms since t0. */
  start: number;
  end: number;
  /** ms since t0 minus epoch ms. */
  offset: number;
  /** Undefined if the plugin didn't record them. */
  kits: Kit[] | undefined;
  arena: Arena;
  limitCircles: LimitCircle[];
  limitUses: LimitUse[];
};

/** Undead Redemption lasts 1.1s longer than the log says. */
const LATE_MS = 1500;
/** There are this many target marks. */
const SIGNS = 17;

/** 0-1, undefined if not recorded. */
export const limitGaugeAt = ({ limitGauge: track = [] }: Actor, t: number) => {
  const percent = track[rowAt(track, 2, t) * 2 + 1];
  return percent === undefined ? undefined : percent / 100;
};

const cut = (span: Span | undefined, t: number) => {
  if (span && span.to > t) span.to = t;
};

const addEvent = (actors: Actor[], e: ReplayEvent) => {
  const actor = actors[e.s];
  if (!actor) return;
  const statusOf = (id: number) => actor.statuses.findLast((s) => s.id === id);
  switch (e.k) {
    case 's': {
      cut(statusOf(e.id), e.t);
      // Permanent statuses are logged as 9999s.
      const until = e.d > 0 && e.d < 9000 ? e.t + e.d * 1000 : Infinity;
      const span = { from: e.t, to: until, until };
      actor.statuses.push({
        ...span,
        id: e.id,
        name: getStatus(e.id)?.name ?? '',
        stacks: e.c ?? 1,
      });
      break;
    }
    case 'r': {
      const status = statusOf(e.id);
      const isLate = status && status.to < e.t;
      if (isLate && hasIcon(e.id) && e.t - status.to < LATE_MS) {
        // A knockout ends it for good.
        if (status.to === status.until) status.to = status.until = e.t;
      } else cut(status, e.t);
      break;
    }
    case 'c':
      actor.casts.push({
        from: e.t,
        to: e.t + e.d * 1000,
        id: e.id,
        name: getAction(e.id)?.name ?? '',
      });
      break;
    case 'x':
      cut(actor.casts.at(-1), e.t);
      break;
    case 'a': {
      if (e.u) actor.uses.push({ t: e.t, id: e.id });
      const cast = actor.casts.at(-1);
      if (cast?.id === e.id) cut(cast, e.t);
      break;
    }
    case 'm':
      // Each mark is on one player at a time. It stays through a knockout.
      actors.forEach(({ signs }) =>
        cut(
          signs.findLast((s) => s.sign === e.id),
          e.t,
        ),
      );
      if (e.on && e.id < SIGNS)
        actor.signs.push({ sign: e.id, from: e.t, to: Infinity });
      break;
    case 'd':
      spansAt(actor.statuses, e.t).forEach((s) => cut(s, e.t));
      break;
    case 'p':
      break;
    default:
      e satisfies never;
  }
};

const actorOf = (
  track: ReplayActor,
  index: number,
  match: Match,
  limitGauge: number[] | undefined,
): Actor => {
  const { name } = track;
  const player = matchPlayers(match).find((p) => p.name === name);
  const color =
    track.kind === 'crystal'
      ? '#7fe9ff'
      : teamColor(match.localTeam, player?.team);
  return {
    index,
    track,
    name,
    job: getJob(player?.job)?.abbr ?? CLASS_JOBS[track.job ?? 0],
    team: player?.team,
    color,
    isLocal: Boolean(player && isLocal(match, player)),
    statuses: [],
    casts: [],
    signs: [],
    uses: [],
    limitGauge,
  };
};

export const buildModel = (
  replay: Replay,
  match: Match,
  timeline?: Partial<MatchTimeline>,
): ReplayModel => {
  const { start = 0, end = replay.length, t0, events } = replay;
  const offset =
    replay.start !== undefined && match.matchStart
      ? replay.start - match.matchStart
      : -t0;
  /** Epoch ms in every `width`th number to ms since t0. */
  const shifted = (track: number[] | undefined, width: number) =>
    track?.map((v, i) => (i % width === 0 ? v + offset : v));

  const actors = replay.actors.map((track, index) =>
    actorOf(
      track,
      index,
      match,
      shifted(timeline?.limitGauge?.[track.name], 2),
    ),
  );
  events.forEach((e) => addEvent(actors, e));

  const ownTeam = match.localTeam ?? 'Astra';
  const teamRank = ({ team }: Actor) => {
    if (!team) return 2;
    return team === ownTeam ? 0 : 1;
  };
  const players = actors
    .filter((a) => a.track.kind === 'player')
    .sort(
      (a, b) =>
        teamRank(a) - teamRank(b) ||
        jobOrder(a.job) - jobOrder(b.job) ||
        a.name.localeCompare(b.name),
    );
  const deaths = events.filter((e) => e.k === 'd');
  const pickups = timeline?.pickups?.map((p) => ({
    ...p,
    t: p.timestamp + offset,
  }));
  // Custom matches can disable kits.
  const hasNoKits = match.matchType === 'Custom' && pickups?.length === 0;

  return {
    actors,
    players,
    crystal: actors.find((a) => a.track.kind === 'crystal'),
    deaths,
    start,
    end,
    offset,
    kits: pickups && kitsOf(pickups, hasNoKits ? undefined : replay.zone),
    arena: arenaOf(
      (timeline?.markers ?? []).map(({ z, path, ...marker }) => ({
        ...marker,
        y: z,
        start: marker.start + offset,
        end: marker.end + offset,
        path: shifted(path, 3),
      })),
      (timeline?.arenaEvents ?? []).map((e) => ({
        ...e,
        t: e.timestamp + offset,
      })),
      players,
    ),
    limitCircles: limitCirclesOf(events, actors),
    limitUses: limitUsesOf(events, actors, deaths),
  };
};

/** "1:23", or "-0:05" before the gates open. */
export const matchClock = ({ start }: ReplayModel, t: number) => {
  const seconds = Math.floor(Math.abs(t - start) / 1000);
  const sign = t < start && seconds > 0 ? '-' : '';
  const rest = String(seconds % 60).padStart(2, '0');
  return `${sign}${Math.floor(seconds / 60)}:${rest}`;
};

/** "1:23 Someone knocked out by Someone Else" */
export const knockoutText = (
  model: ReplayModel,
  { t, s, g }: ReplayModel['deaths'][number],
) => {
  const victim = model.actors[s]?.name ?? '';
  const killer = model.actors[g]?.name;
  const text = killer
    ? tr('{0} knocked out by {1}', victim, killer)
    : tr('{0} knocked out', victim);
  return `${matchClock(model, t)} ${text}`;
};
