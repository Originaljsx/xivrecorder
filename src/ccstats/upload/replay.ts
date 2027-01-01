/**
 * The replay in the website's format, the same as the plugin's
 * WebsiteDetails.cs. Times are in 0.1s, positions in 0.1 yalms.
 */
import { buildModel, type Actor, type ReplayModel } from '../replay/model';
import { hasIcon } from '../replay/icons';
import { positionAt, rowAt, stateAt } from '../replay/track';
import type {
  ArenaMarkerInfo,
  Match,
  MatchTimeline,
  ProgressPoint,
  Replay,
} from '../types';
import { steps, tenths, type PlaceOf } from './format';

/** In the plugin's order. */
const MARKERS = [
  'Bomb',
  'BombOrb',
  'Feather',
  'Tornado',
  'SwiftOrb',
  'Yojimbo',
  'Onmyoji',
  'Gold',
  'Antlion',
  'Sabotender',
  'Acutender',
  'Cast',
  'TrickFloor',
  'Flip',
  'GeyserCircle',
  'LimitCircle',
];
const GUARD = 3054;
const HALVED_GUARD = 3673;
const RADIANT_AEGIS = 3224;
/** Relentless Shrapnel and Celestial River. */
const STACKS: Partial<Record<number, number>> = { 3053: 5, 3105: 3 };
const ELIXIR = 29055;

/** The website fills in between samples this far apart. */
const SAMPLE_MS = 400;
const STOPPED_MS = 500;
const JUMP_YALMS = 30;
/** A status that isn't counting down. */
const LONG_MS = 600_000;

const time = (ms: number) =>
  Math.min(65_535, Math.max(0, Math.round(ms / 100)));

const samplesOf = ({ track }: Actor, end: number) => {
  const rows = (flat: number[] | undefined, size: number) =>
    (flat ?? []).filter((_, i) => i % size === 0);
  const times = [
    ...new Set([
      ...rows(track.pos, 5),
      ...rows(track.vit, 4),
      ...rows(track.shield, 2),
    ]),
  ]
    .filter((t) => t <= end && rowAt(track.pos, 5, t) >= 0)
    .sort((a, b) => a - b);
  const all = times.flatMap((t) => {
    const at = positionAt(track, t);
    return at ? [{ t, at, ...stateOnly(stateAt(track, t)) }] : [];
  });
  const kept: typeof all = [];
  all.forEach((sample, i) => {
    const last = kept.at(-1);
    const next = all[i + 1];
    if (last && next) {
      const died = (sample.hp === 0) !== (last.hp === 0);
      const jumped =
        Math.abs(sample.at.x - last.at.x) + Math.abs(sample.at.y - last.at.y) >
        JUMP_YALMS;
      const stopped = next.t - sample.t > STOPPED_MS;
      const isSoon = time(sample.t) - time(last.t) < SAMPLE_MS / 100;
      if (isSoon && !died && !jumped && !stopped) return;
    }
    kept.push(sample);
  });
  return kept;
};

const stateOnly = ({ hp, mp, shield }: ReturnType<typeof stateAt>) => ({
  hp,
  mp,
  shield,
});

const trackOf = (player: Actor, place: number, end: number) => {
  const samples = samplesOf(player, end);
  const series = (value: (s: (typeof samples)[number]) => number) =>
    steps(samples.map(value));
  const uses = player.uses.filter((u) => u.t <= end && u.id <= 65_535);
  const { vit } = player.track;
  return {
    p: place,
    hp: Math.max(...vit.filter((_, i) => i % 4 === 2)),
    t: series((s) => time(s.t)),
    x: series((s) => tenths(s.at.x)),
    z: series((s) => tenths(s.at.y)),
    r: series((s) => Math.round((s.at.h / Math.PI) * 32)),
    h: series((s) => (s.hp ? Math.max(1, Math.floor(s.hp / 100)) : 0)),
    m: series((s) => Math.floor(s.mp / 100)),
    s: series((s) => Math.round(s.shield)),
    // The log doesn't have the limit gauge.
    lt: [],
    lv: [],
    ut: steps(uses.map((u) => time(u.t))),
    ua: uses.map((u) => u.id),
  };
};

const guardsOf = (player: Actor, place: number) => {
  const halved = player.statuses.filter((s) => s.id === HALVED_GUARD);
  const whole = player.statuses.filter((s) => s.id === GUARD);
  return whole.map((guard) => {
    const cracked = halved.find(
      (s) => s.from >= guard.from && s.from <= guard.to + 500,
    );
    return [
      place,
      time(guard.from),
      cracked ? time(cracked.from) : -1,
      time(Math.max(guard.to, cracked?.to ?? 0)),
    ];
  });
};

const isSent = (id: number) =>
  id !== GUARD && id !== HALVED_GUARD && (hasIcon(id) || id === RADIANT_AEGIS);

const statusesOf = (player: Actor, place: number, end: number) =>
  player.statuses
    .filter((s) => isSent(s.id) && s.from <= end)
    .map((s) => {
      const last = Math.min(s.to, end);
      const most = STACKS[s.id];
      return [
        place,
        s.id,
        time(s.from),
        time(last),
        time(Math.min(s.until, last + LONG_MS)),
        ...(most ? [Math.min(most, Math.max(1, s.stacks))] : []),
      ];
    });

const elixirsOf = (player: Actor, place: number, end: number) =>
  player.casts
    .filter((c) => c.id === ELIXIR && c.from <= end)
    .map((c) => [place, time(c.from), time(Math.min(c.to, end))]);

const marksOf = (
  { limitCircles, offset }: ReplayModel,
  markers: ArenaMarkerInfo[],
  placeOf: PlaceOf,
) => {
  const extra = ({ kind, id, path = [], player }: ArenaMarkerInfo) => {
    if (kind === 'Cast') return [id];
    if (kind === 'Gold') return player ? [placeOf(player)] : [];
    return path.map((v, i) => (i % 3 ? tenths(v) : time(v + offset)));
  };
  const arena = markers
    .filter((m) => m.end + offset >= 0)
    .map((m) => [
      MARKERS.indexOf(m.kind),
      time(m.start + offset),
      time(m.end + offset),
      tenths(m.x),
      tenths(m.z),
      ...extra(m),
    ]);
  const circles = limitCircles.map((c) => [
    MARKERS.indexOf('LimitCircle'),
    time(c.start),
    time(c.end),
    tenths(c.x),
    tenths(c.y),
    c.id,
    placeOf(c.by.name),
  ]);
  return [...arena, ...circles];
};

export const replayFor = (
  match: Match,
  timeline: MatchTimeline,
  replay: Replay,
  placeOf: PlaceOf,
) => {
  const model = buildModel(replay, match, timeline);
  const { start, end, offset, crystal } = model;
  const players = model.players.flatMap((player) => {
    const place = placeOf(player.name);
    return place >= 0 && player.track.pos.length ? [{ player, place }] : [];
  });
  const progress = (points: ProgressPoint[] = []) => ({
    t: steps(points.map((p) => time(p.t + offset))),
    v: steps(points.map((p) => tenths(p.p))),
  });
  const crystalAt = (column: number) =>
    steps(
      (crystal?.track.pos ?? [])
        .filter((_, i) => i % 5 === column)
        .map(column ? tenths : time),
    );
  const events = (kind: string) =>
    (timeline.arenaEvents ?? []).filter((e) => e.kind === kind);
  const each = (
    of: (player: Actor, place: number, end: number) => number[][],
  ) =>
    players
      .flatMap(({ player, place }) => of(player, place, end))
      .filter((row) => row.every(Number.isFinite));
  return {
    v: 1,
    start: time(start),
    end: time(end),
    players: players.map(({ player, place }) => trackOf(player, place, end)),
    crystal: { t: crystalAt(0), x: crystalAt(1), z: crystalAt(2) },
    position: progress(timeline.crystalPosition),
    astra: progress(timeline.teamProgress.Astra),
    umbra: progress(timeline.teamProgress.Umbra),
    kills: timeline.kills
      .map((k) => [
        time(k.timestamp + offset),
        placeOf(k.victim),
        placeOf(k.killer),
      ])
      .filter(([, victim = -1]) => victim >= 0),
    kits: (timeline.pickups ?? []).map((p) => [
      time(p.timestamp + offset),
      placeOf(p.player),
      tenths(p.x),
      tenths(p.z),
    ]),
    marks: marksOf(model, timeline.markers ?? [], placeOf),
    guards: each(guardsOf),
    statuses: each(statusesOf),
    elixirs: each(elixirsOf),
    caught: events('Turbulence').map((e) => [
      time(e.timestamp + offset),
      ...e.players.map(placeOf).filter((place) => place >= 0),
    ]),
    heat: events('HeatWave').map((e) => time(e.timestamp + offset)),
  };
};

/** Target marks, in 0.1s since the gates opened. */
export const signsFor = (match: Match, replay: Replay, placeOf: PlaceOf) => {
  const { players, start, end } = buildModel(replay, match);
  return players.flatMap((player) => {
    const place = placeOf(player.name);
    if (place < 0) return [];
    return player.signs
      .filter((s) => s.from <= end)
      .map((s) => [
        place,
        s.sign,
        Math.round((s.from - start) / 100),
        Math.round((Math.min(s.to, end) - start) / 100),
      ]);
  });
};
