/**
 * The Timeline, Graphs and Actions tabs in the website's format, the same as
 * the plugin's WebsiteTimeline.cs. Times are in 0.01s since the gates opened.
 */
import type { LogPart } from '../data/build';
import type {
  ActionSums,
  ActionSummary,
  MatchTimeline,
  PlayerState,
  ProgressPoint,
  TeamName,
} from '../types';
import { steps, tenths, type PlaceOf } from './format';

/** In the plugin's order. */
const ARENA_EVENTS = [
  'Eruption',
  'BombCore',
  'Feathers',
  'Turbulence',
  'PneumaticParade',
  'Tsujigiri',
  'Onmyojutsu',
  'HeatWave',
  'Antlion',
  'Sabotender',
  'Acutender',
  'TatamiTwist',
];
/** Medicine kits have the elixir's icon in the plugin. */
const MEDICINE_KIT = { kind: 6, action: 29055 };
const MAX_TIME = 200_000;
const MAX_STATUSES = 60;

const snapshot = (state: PlayerState | undefined) =>
  state && [
    state.maxHp,
    state.hp,
    state.maxMp,
    state.mp,
    Math.min(255, Math.round(state.shield)),
    state.statuses
      .filter(([id, stacks]) => id > 0 && stacks >= 0)
      .slice(0, MAX_STATUSES),
  ];

const whole = (n: number) => Math.max(0, Math.round(n));

/** The website also takes what isn't on the scoreboard, which is unknown. */
const totals = (place: number, sums: ActionSums) => [
  place,
  whole(sums.targets),
  whole(sums.statusHits),
  whole(sums.statusMisses),
  whole(sums.damage),
  0,
  whole(sums.heal),
  0,
  whole(sums.mpDrain),
  whole(sums.mpGain),
];

const actionRow =
  (source: number, placeOf: PlaceOf) => (row: ActionSummary) => [
    source,
    row.isStatus ? 1 : 0,
    row.id,
    whole(row.casts),
    whole(row.targets),
    Object.entries(row.on)
      .map(([alias, sums]) => totals(placeOf(nameIn(alias)), sums))
      .filter(([place = -1]) => place >= 0),
  ];

/** Names have two words, the world comes after them. */
const nameIn = (alias: string) => alias.split(' ').slice(0, 2).join(' ');

export const timelineFor = (
  { start, end }: { start: number; end: number },
  timeline: MatchTimeline,
  log: LogPart,
  placeOf: PlaceOf,
) => {
  const time = (at: number) =>
    Math.min(MAX_TIME, Math.max(0, Math.round((at - start) / 10)));
  const series = (points: ProgressPoint[] = [], scale = tenths) => ({
    t: steps(points.map((p) => time(p.t))),
    v: steps(points.map((p) => scale(p.p))),
  });
  const team = (name: TeamName) => series(timeline.teamProgress[name]);
  const checkpoint = (name: TeamName) =>
    series(timeline.teamMidProgress[name], Math.round);
  const snapshots = (all: Record<string, PlayerState> = {}) =>
    Object.fromEntries(
      Object.entries(all).flatMap(([name, state]) =>
        placeOf(name) >= 0 ? [[placeOf(name), snapshot(state)]] : [],
      ),
    );
  const places = (names: string[]) => [
    ...new Set(names.map(placeOf).filter((place) => place >= 0)),
  ];
  const nameOf = new Map(log.players.map((p) => [p.id, p.name]));
  const deathOf = (victim: string, t: number) =>
    log.deaths.find((d) => nameOf.get(d.player) === victim && d.t === t);
  const medkits = (timeline.pickups ?? []).map((p) => [
    time(p.timestamp),
    MEDICINE_KIT.kind,
    MEDICINE_KIT.action,
    placeOf(p.player),
    0,
  ]);
  const rows = Object.entries(timeline.actions).map(([alias, actions]) => ({
    place: placeOf(nameIn(alias)),
    actions,
  }));
  return {
    v: 1,
    end: time(end),
    late: false,
    crystal: series(timeline.crystalPosition),
    astra: team('Astra'),
    umbra: team('Umbra'),
    astraMid: checkpoint('Astra'),
    umbraMid: checkpoint('Umbra'),
    special: timeline.mapEvents.map((e) => time(e.timestamp)),
    kills: timeline.kills
      .filter((k) => placeOf(k.victim) >= 0)
      .map((k) => {
        const { mp, guardAgo } = deathOf(k.victim, k.timestamp) ?? {};
        return {
          t: time(k.timestamp),
          v: placeOf(k.victim),
          k: placeOf(k.killer),
          npc: k.killerNpc ?? null,
          mp: mp ?? null,
          guard: guardAgo === undefined ? null : Math.round(guardAgo * 100),
          vs: snapshot(k.victimSnapshot),
          ks: snapshot(k.killerSnapshot),
        };
      }),
    limits: timeline.limitBreaks
      .filter((l) => placeOf(l.actor) >= 0)
      .map((l) => ({
        t: time(l.timestamp),
        hit: l.effectTimestamp ? time(l.effectTimestamp) : null,
        a: placeOf(l.actor),
        id: l.actionId,
        on: placeOf(l.targets[0]),
        all: places(l.targets),
        cs: snapshots(l.castSnapshots),
        es: snapshots(l.effectSnapshots),
      })),
    arena: (timeline.arenaEvents ?? [])
      .filter((e) => e.timestamp >= start)
      .map((e) => [
        time(e.timestamp),
        ARENA_EVENTS.indexOf(e.kind),
        e.value,
        ...places(e.players),
      ]),
    keys: [
      ...log.keyActions
        .filter((a) => a.t >= start)
        .map((a) => [
          time(a.t),
          a.kind,
          a.action,
          placeOf(nameOf.get(a.actor)),
          a.status,
          ...places(a.targets.flatMap((id) => nameOf.get(id) ?? [])),
        ]),
      ...medkits,
    ]
      .filter(([, , , place = -1]) => place >= 0)
      .sort(([a = 0], [b = 0]) => a - b),
    actions: rows.flatMap(({ place, actions }) =>
      place < 0
        ? []
        : actions
            .filter((a) => !a.isMedkit && !a.isUnknown)
            .map(actionRow(place, placeOf)),
    ),
    hasActions: true,
    kits: rows.flatMap(({ place, actions }) =>
      actions
        .filter((a) => a.isMedkit && place >= 0)
        .map((a) => [place, a.casts, a.heal]),
    ),
  };
};
