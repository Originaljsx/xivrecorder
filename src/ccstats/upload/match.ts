/** A match in the website's format, the same as the plugin's WebsiteMatch.cs. */
import type { Details } from '../data/build';
import { WORLDS, type PlayerStats } from 'pvp-log';
import { TIERS, jobOf, type LogPart } from '../data/build';
import { aliasOf, hasCrystal, matchPlayers } from '../stats/match';
import type { Match, MatchPlayer, Rank } from '../types';
import { packed, type PlaceOf } from './format';
import { replayFor, signsFor } from './replay';
import { timelineFor } from './timeline';

/** What the player agreed to send besides the scoreboard. */
export type Included = { details: boolean; timeline: boolean };

const TEAM_SIZE = 5;

/**
 * Ranked and finished. Not with scores from the log: the website tells matches
 * apart by their scores, so it would list the match twice.
 */
export const isShareable = (match: Match) =>
  match.matchType === 'Ranked' &&
  !match.estimated &&
  Boolean(match.arena && match.matchStart && match.matchEnd) &&
  matchPlayers(match).some((p) => aliasOf(p) === match.localPlayer);

const tierOf = (tier: string | undefined) =>
  Math.max(0, TIERS.indexOf(tier ?? 'None'));

const rankFor = (rank: Rank | undefined) =>
  rank ? { ...rank, tier: tierOf(rank.tier) } : null;

const amounts = (by: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(by)
      .filter(([, n]) => n >= 0.5)
      .map(([id, n]) => [id, Math.round(n)]),
  );

const advancedFor = ({
  shields,
  mitigated,
  amplified,
  healed,
}: PlayerStats) => ({
  shield: {
    given: Math.round(shields?.given ?? 0),
    effective: Math.round(shields?.effective ?? 0),
    absorbed: Math.round(shields?.absorbed ?? 0),
    blocked: Math.round(shields?.blocked ?? 0),
    statuses: Object.fromEntries(
      Object.entries(shields?.by ?? {}).map(([id, row]) => [
        id,
        row.map(Math.round),
      ]),
    ),
  },
  mitigation: {
    total: Math.round(mitigated?.total ?? 0),
    statuses: amounts(mitigated?.by ?? {}),
  },
  amplification: {
    total: Math.round(amplified?.total ?? 0),
    statuses: amounts(amplified?.by ?? {}),
  },
  healing: {
    healed: Math.round(healed?.total ?? 0),
    sources: amounts(healed?.by ?? {}),
    effective: amounts(healed?.effectiveBy ?? {}),
    reduced: amounts(healed?.reducedBy ?? {}),
  },
});

/** Players who left aren't on the scoreboard. */
const leftOf = (stayed: MatchPlayer[], log: LogPart | undefined) => {
  const open = {
    Astra: TEAM_SIZE - stayed.filter((p) => p.team === 'Astra').length,
    Umbra: TEAM_SIZE - stayed.filter((p) => p.team === 'Umbra').length,
  };
  return (log?.players ?? []).flatMap(({ name, worldId, job, team }) => {
    const world = WORLDS[worldId] ?? '';
    const isOn = stayed.some((p) => p.name === name && p.world === world);
    if (isOn || !world || open[team] <= 0) return [];
    open[team] -= 1;
    return [{ name, world, team, job: jobOf(job), tier: 0, riser: null }];
  });
};

export const matchFor = async (
  match: Match,
  { timeline, log, replay }: Details,
  included: Included,
) => {
  const stayed = matchPlayers(match);
  const left = leftOf(stayed, log);
  const everyone = [...stayed, ...left];
  const placeOf: PlaceOf = (name) => everyone.findIndex((p) => p.name === name);
  const statsOf = new Map(
    log?.players.map((p) => [p.name, log.stats[p.id]] as const),
  );
  const uploader = stayed.find((p) => aliasOf(p) === match.localPlayer);
  const { matchStart: start = 0, matchEnd: end = 0 } = match;
  // The website would show the crystal in the middle all the time.
  const isDetailed =
    included.details && timeline && log && hasCrystal(timeline);
  return {
    clientId: match.id,
    map: match.arena,
    matchType: 'Ranked',
    endedAt: new Date(end).toISOString(),
    durationS: match.duration,
    winner: match.winner === 'Unknown' ? null : match.winner,
    progress: {
      Astra: match.teams.Astra?.progress ?? 0,
      Umbra: match.teams.Umbra?.progress ?? 0,
    },
    uploader: {
      name: uploader?.name,
      world: uploader?.world,
      rankAfter: rankFor(match.rankAfter),
      rankBefore: rankFor(match.rankBefore),
    },
    replay:
      isDetailed && replay
        ? await packed(replayFor(match, timeline, replay, placeOf))
        : null,
    signs: included.details && replay ? signsFor(match, replay, placeOf) : null,
    timeline:
      isDetailed && included.timeline
        ? await packed(timelineFor({ start, end }, timeline, log, placeOf))
        : null,
    players: stayed.map((p) => {
      const stats = statsOf.get(p.name);
      return {
        name: p.name,
        world: p.world,
        team: p.team,
        job: p.job,
        tier: tierOf(p.rankTier),
        riser: p.rankRiser ?? null,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        damageDealt: p.damageDealt,
        damageTaken: p.damageTaken,
        hpRestored: p.hpRestored,
        crystalS: p.timeOnCrystal,
        advanced: included.details && stats ? advancedFor(stats) : null,
      };
    }),
    left,
  };
};
