/** Tells the teams apart by where the players start, and who pushes more. */
export type Point = { x: number; y: number };

export type Teams = {
  /** By entity id. 1 is the local player's team, 2 the enemies. */
  byId: Map<string, 1 | 2>;
  /** Centers of where the teams start. */
  ours: Point;
  theirs: Point;
};

const center = (points: Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
});

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export const teamAt = (p: Point, { ours, theirs }: Omit<Teams, 'byId'>) =>
  distance(p, ours) <= distance(p, theirs) ? 1 : 2;

/** Undefined without the local player or anyone else. */
export const findTeams = (
  positions: Map<string, Point>,
  localId: string | undefined,
): Teams | undefined => {
  const local = positions.get(localId ?? '');
  if (!local || positions.size < 2) return undefined;
  const all = [...positions];

  // Starts with the player furthest away as the enemy team.
  let ours = local;
  let theirs = all
    .map(([, p]) => p)
    .reduce((a, b) => (distance(b, local) > distance(a, local) ? b : a));
  let byId: Teams['byId'] = new Map();
  for (let pass = 0; pass < 3; pass++) {
    const centers = { ours, theirs };
    byId = new Map(
      all.map(([id, p]) => [id, id === localId ? 1 : teamAt(p, centers)]),
    );
    const team = (n: number) =>
      all.filter(([id]) => byId.get(id) === n).map(([, p]) => p);
    if (team(2).length === 0) break;
    ours = center(team(1));
    theirs = center(team(2));
  }
  return { byId, ours, theirs };
};

/** How far the crystal is from the middle, towards the enemies' side. */
export const crystalProgress = (crystal: Point, { ours, theirs }: Teams) => {
  const lane = { x: theirs.x - ours.x, y: theirs.y - ours.y };
  const length = Math.hypot(lane.x, lane.y);
  if (length === 0) return 0;
  const middle = center([ours, theirs]);
  return (
    ((crystal.x - middle.x) * lane.x + (crystal.y - middle.y) * lane.y) / length
  );
};
