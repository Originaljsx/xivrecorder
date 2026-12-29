
import { ccTerritoryIds } from '../main/constants';

/** Player ids look like 10xxxxxx. */
export function isPlayerEntity(entityId: string): boolean {
  return entityId.length === 8 && entityId.startsWith('10');
}

/** NPC ids look like 40xxxxxx. */
export function isEnemyEntity(entityId: string): boolean {
  return entityId.length === 8 && entityId.startsWith('40');
}

export function isCCTerritory(zoneId: number): boolean {
  return ccTerritoryIds.has(zoneId);
}

/** BNpcName id */
export const TACTICAL_CRYSTAL_NAME_ID = 11350;

/**
 * The name is only for older logs and test fixtures. npcNameId works in every
 * client language.
 */
export function isTacticalCrystal(npcNameId: number, name: string): boolean {
  return npcNameId === TACTICAL_CRYSTAL_NAME_ID || name === 'Tactical Crystal';
}

/** X/Y in the log. Z is height. */
export type Point2 = { x: number; y: number };

/**
 * 1 is the local player's team, 2 the enemy team. The log doesn't say which one
 * is Astra or Umbra, PvpStatsLink fills that in later.
 */
export type SpawnTeams = {
  teamById: Map<string, number>;
  friendlyCentroid: Point2;
  enemyCentroid: Point2;
};

function centroid(points: Point2[]): Point2 {
  if (points.length === 0) return { x: 0, y: 0 };
  const sum = points.reduce(
    (acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }),
    { x: 0, y: 0 },
  );
  return { x: sum.x / points.length, y: sum.y / points.length };
}

function dist2(a: Point2, b: Point2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * Splits players into teams by spawn position, since both teams are stuck in
 * their base until the match starts.
 * Two k-means passes, seeded with the local player and the player furthest from
 * them.
 * Undefined without a local player position or with fewer than two players.
 */
export function assignTeamsBySpawn(
  positions: Map<string, Point2>,
  localEntityId: string | undefined,
): SpawnTeams | undefined {
  if (!localEntityId) return undefined;
  const local = positions.get(localEntityId);
  if (!local || positions.size < 2) return undefined;

  let enemySeed: Point2 | undefined;
  let bestDist = -1;
  positions.forEach((p, id) => {
    if (id === localEntityId) return;
    const d = dist2(p, local);
    if (d > bestDist) {
      bestDist = d;
      enemySeed = p;
    }
  });
  if (!enemySeed) return undefined;

  let friendlyCentroid: Point2 = local;
  let enemyCentroid: Point2 = enemySeed;
  const teamById = new Map<string, number>();

  for (let pass = 0; pass < 3; pass++) {
    const friendly: Point2[] = [];
    const enemy: Point2[] = [];

    positions.forEach((p, id) => {
      // The local player always stays on their own team.
      const isFriendly =
        id === localEntityId ||
        dist2(p, friendlyCentroid) <= dist2(p, enemyCentroid);
      teamById.set(id, isFriendly ? 1 : 2);
      (isFriendly ? friendly : enemy).push(p);
    });

    if (enemy.length === 0) break;
    friendlyCentroid = centroid(friendly);
    enemyCentroid = centroid(enemy);
  }

  return { teamById, friendlyCentroid, enemyCentroid };
}

/** For players who join late. */
export function teamForPosition(p: Point2, teams: SpawnTeams): number {
  return dist2(p, teams.friendlyCentroid) <= dist2(p, teams.enemyCentroid)
    ? 1
    : 2;
}

/**
 * Crystal position along the line between the spawns, in arena units. 0 is the
 * middle, positive is towards the enemy goal.
 */
export function crystalProgressAlongLane(
  crystal: Point2,
  teams: SpawnTeams,
): number {
  const ax = teams.enemyCentroid.x - teams.friendlyCentroid.x;
  const ay = teams.enemyCentroid.y - teams.friendlyCentroid.y;
  const len = Math.hypot(ax, ay);
  if (len === 0) return 0;

  const mid = {
    x: (teams.enemyCentroid.x + teams.friendlyCentroid.x) / 2,
    y: (teams.enemyCentroid.y + teams.friendlyCentroid.y) / 2,
  };

  return ((crystal.x - mid.x) * ax + (crystal.y - mid.y) * ay) / len;
}
