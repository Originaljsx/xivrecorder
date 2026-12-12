/**
 * Colours, job tables and formatting that mirror the PvpStats plugin
 * (https://github.com/wrath16/PvpStats) so the CC Stats screens read the
 * same as the in-game windows.
 */
import { PvpStatsMatch, PvpStatsPlayer, PvpStatsRank } from 'main/types';

/** Dalamud ImGuiColors + PvpStats ColorConfiguration defaults. */
export const CC = {
  white: '#ffffff',
  grey: '#b3b3b3',
  grey3: '#808080',
  yellow: '#ffff66',
  orange: '#ffb500',
  red: '#ff0000',
  tankBlue: '#0099ff',
  healerGreen: '#00cc22',
  dpsRed: '#b40000',
  parsedPink: '#e268a8',

  header: '#ffff66',
  localPlayer: '#ffff66',
  win: '#00cc22',
  loss: '#ff0000',
  other: '#b3b3b3',
  playerTeam: '#0099ff',
  enemyTeam: '#b40000',
  favorite: '#ffff66',
  /** Player-row background alpha (PvpStats `PlayerRowAlpha`). */
  playerRowAlpha: 0.3,
  /** Team-row background alpha (PvpStats `TeamRowAlpha`). */
  teamRowAlpha: 0.6,
};

export const withAlpha = (hex: string, alpha: number) => {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export type TeamName = 'Astra' | 'Umbra';
export type SubRole = 'TANK' | 'HEALER' | 'MELEE' | 'RANGED' | 'CASTER';

type JobInfo = {
  abbr: string;
  name: string;
  subRole: SubRole;
  /** Game icon id (TextureHelper.JobIcons). */
  icon: number;
};

/** Ordered exactly like the PvpStats `Job` enum. */
export const JOBS: JobInfo[] = [
  { abbr: 'PLD', name: 'Paladin', subRole: 'TANK', icon: 62119 },
  { abbr: 'WAR', name: 'Warrior', subRole: 'TANK', icon: 62121 },
  { abbr: 'DRK', name: 'Dark Knight', subRole: 'TANK', icon: 62132 },
  { abbr: 'GNB', name: 'Gunbreaker', subRole: 'TANK', icon: 62137 },
  { abbr: 'WHM', name: 'White Mage', subRole: 'HEALER', icon: 62124 },
  { abbr: 'SCH', name: 'Scholar', subRole: 'HEALER', icon: 62128 },
  { abbr: 'AST', name: 'Astrologian', subRole: 'HEALER', icon: 62133 },
  { abbr: 'SGE', name: 'Sage', subRole: 'HEALER', icon: 62140 },
  { abbr: 'MNK', name: 'Monk', subRole: 'MELEE', icon: 62120 },
  { abbr: 'DRG', name: 'Dragoon', subRole: 'MELEE', icon: 62122 },
  { abbr: 'NIN', name: 'Ninja', subRole: 'MELEE', icon: 62130 },
  { abbr: 'SAM', name: 'Samurai', subRole: 'MELEE', icon: 62134 },
  { abbr: 'RPR', name: 'Reaper', subRole: 'MELEE', icon: 62139 },
  { abbr: 'VPR', name: 'Viper', subRole: 'MELEE', icon: 62141 },
  { abbr: 'BRD', name: 'Bard', subRole: 'RANGED', icon: 62123 },
  { abbr: 'MCH', name: 'Machinist', subRole: 'RANGED', icon: 62131 },
  { abbr: 'DNC', name: 'Dancer', subRole: 'RANGED', icon: 62138 },
  { abbr: 'BLM', name: 'Black Mage', subRole: 'CASTER', icon: 62125 },
  { abbr: 'SMN', name: 'Summoner', subRole: 'CASTER', icon: 62127 },
  { abbr: 'RDM', name: 'Red Mage', subRole: 'CASTER', icon: 62135 },
  { abbr: 'PCT', name: 'Pictomancer', subRole: 'CASTER', icon: 62142 },
];

const JOB_BY_ABBR = new Map(JOBS.map((j, i) => [j.abbr, { ...j, order: i }]));

export const getJob = (abbr?: string) =>
  abbr ? JOB_BY_ABBR.get(abbr.toUpperCase()) : undefined;

export const jobOrder = (abbr?: string) => getJob(abbr)?.order ?? 99;

export const subRoleColor = (role?: SubRole) => {
  switch (role) {
    case 'TANK':
      return CC.tankBlue;
    case 'HEALER':
      return CC.healerGreen;
    case 'MELEE':
      return CC.dpsRed;
    case 'RANGED':
      return CC.orange;
    case 'CASTER':
      return CC.parsedPink;
    default:
      return CC.white;
  }
};

export const jobColor = (abbr?: string) => subRoleColor(getJob(abbr)?.subRole);

/** "Name World" alias as PvpStats stores it. */
export const playerAlias = (p: { name: string; world: string }) =>
  `${p.name} ${p.world}`.trim();

export const matchPlayers = (m: PvpStatsMatch): PvpStatsPlayer[] => [
  ...(m.teams.Astra?.players ?? []),
  ...(m.teams.Umbra?.players ?? []),
];

export const getLocalPlayer = (m: PvpStatsMatch) =>
  m.localPlayer
    ? matchPlayers(m).find((p) => playerAlias(p) === m.localPlayer)
    : undefined;

/** Find a player by "Name World" alias or bare name. */
export const findPlayer = (m: PvpStatsMatch, nameOrAlias?: string) => {
  if (!nameOrAlias) return undefined;
  const all = matchPlayers(m);
  return (
    all.find((p) => playerAlias(p) === nameOrAlias) ??
    all.find((p) => p.name === nameOrAlias)
  );
};

export type MatchResult = 'WIN' | 'LOSS' | 'OTHER';

export const matchResult = (m: PvpStatsMatch): MatchResult => {
  if (!m.localTeam || !m.winner || m.winner === 'Unknown') return 'OTHER';
  return m.winner === m.localTeam ? 'WIN' : 'LOSS';
};

export const resultColor = (r: MatchResult) =>
  r === 'WIN' ? CC.win : r === 'LOSS' ? CC.loss : CC.other;

/** PvpStats GetTeamColor: local team blue, enemy red. */
export const teamColor = (localTeam: TeamName | undefined, team?: TeamName) => {
  if (!team) return CC.grey;
  if (!localTeam) return team === 'Astra' ? CC.playerTeam : CC.enemyTeam;
  return team === localTeam ? CC.playerTeam : CC.enemyTeam;
};

export const ARENA_NAMES: Record<string, string> = {
  Palaistra: 'The Palaistra',
  VolcanicHeart: 'The Volcanic Heart',
  CloudNine: 'Cloud Nine',
  ClockworkCastleTown: 'Clockwork Castletown',
  RedSands: 'The Red Sands',
  BaysideBattleground: 'Bayside Battleground',
  ArcheiaHarmonias: 'Archeia Harmonias',
};

export const arenaName = (arena?: string) =>
  arena ? (ARENA_NAMES[arena] ?? arena) : 'Unknown';

/** PlayerRank.ToString(). */
export const rankString = (rank?: PvpStatsRank) => {
  if (!rank) return '';
  let s = rank.tier && rank.tier !== 'None' ? rank.tier : '';
  if (['Crystal', 'Omega', 'Ultima'].includes(rank.tier)) {
    if (rank.credit !== undefined && rank.credit !== null) {
      s += `   ${rank.credit}`;
    }
  } else {
    if (rank.riser) s += ` ${rank.riser}   `;
    if (rank.stars !== undefined && rank.stars !== null) {
      s += '★'.repeat(rank.stars) + '☆'.repeat(Math.max(0, 3 - rank.stars));
    }
  }
  return s.trim();
};

/** Player rank (tier + riser) as shown beside names in the match header. */
export const playerRankString = (p: PvpStatsPlayer) => {
  if (!p.rankTier || p.rankTier === 'None') return '';
  if (['Crystal', 'Omega', 'Ultima'].includes(p.rankTier)) return p.rankTier;
  return p.rankRiser ? `${p.rankTier} ${p.rankRiser}` : p.rankTier;
};

const TIER_ORDER = [
  'None',
  'Bronze',
  'Silver',
  'Gold',
  'Platinum',
  'Diamond',
  'Crystal',
];
const RISERS: Record<string, number> = {
  None: 1,
  Bronze: 3,
  Silver: 3,
  Gold: 4,
  Platinum: 4,
  Diamond: 5,
  Crystal: 0,
  Omega: 0,
  Ultima: 0,
};

/** PlayerRank.TotalCredit (non-crystal ranks map below 0). */
export const totalCredit = (rank?: PvpStatsRank): number | undefined => {
  if (!rank) return undefined;
  if (['Crystal', 'Omega', 'Ultima'].includes(rank.tier)) return rank.credit;
  const totalStars = (tier: string, riser?: number, stars?: number) => {
    let count = 0;
    const idx = TIER_ORDER.indexOf(tier);
    for (let i = idx - 1; i >= 0; i -= 1) count += RISERS[TIER_ORDER[i]] * 3;
    if (riser) count += (RISERS[tier] - riser) * 3;
    return count + (stars ?? 0);
  };
  const max = totalStars('Crystal');
  return (max - totalStars(rank.tier, rank.riser, rank.stars)) * -100;
};

/** ImGuiHelper.GetTimeSpanString. */
export const timeSpan = (seconds?: number) => {
  if (seconds === undefined || seconds === null || Number.isNaN(seconds)) {
    return '';
  }
  const neg = seconds < 0;
  const total = Math.floor(Math.abs(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const body =
    h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;
  return neg ? `-${body}` : body;
};

export const pct = (v: number, digits = 1) =>
  Number.isFinite(v) ? `${(v * 100).toFixed(digits)}%` : '';

export const num = (v?: number, digits = 0) =>
  v === undefined || v === null || !Number.isFinite(v)
    ? ''
    : digits === 0
      ? String(Math.round(v))
      : v.toFixed(digits);

export const localDateTime = (ms?: number) => {
  if (!ms) return '';
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(
    d.getHours(),
  )}:${p(d.getMinutes())}`;
};

/** DateTime.ToLocalTime().ToString() style used in the match header. */
export const localDateTimeLong = (ms?: number) => {
  if (!ms) return '';
  const d = new Date(ms);
  const h = d.getHours() % 12 || 12;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${h}:${p(d.getMinutes())}:${p(
    d.getSeconds(),
  )} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};

/**
 * ImGuiHelper.ColorScale: linear red→green blend, then lightened to full
 * value (Dalamud `Lighten`).
 */
export const colorScale = (
  value: number,
  min: number,
  max: number,
  invert = false,
) => {
  let p = (value - min) / (max - min);
  if (!Number.isFinite(p)) p = 0;
  p = Math.max(0, Math.min(1, p));
  if (invert) p = 1 - p;
  const r = 1 - p;
  const g = p;
  const m = Math.max(r, g, 0.0001);
  return `rgb(${Math.round((r / m) * 255)}, ${Math.round((g / m) * 255)}, 0)`;
};

/** CrystallineConflictStatsManager ranges for colour scaling. */
const AVG_MATCH_MIN = 5;
export const STAT_RANGES = {
  kills: [1, 4],
  deaths: [1, 3],
  assists: [4, 8],
  damageDealt: [450000, 850000],
  damageTaken: [450000, 850000],
  hpRestored: [350000, 1000000],
  timeOnCrystal: [35, 110],
  contrib: [0.15, 0.25],
  kda: [1, 8],
  killParticipation: [0.6, 0.9],
  damagePerKA: [60000, 120000],
  damagePerLife: [190000, 400000],
  damageTakenPerLife: [150000, 320000],
  hpRestoredPerLife: [120000, 600000],
  // From the IINACT log (lower is better for all three).
  mpOnDeath: [2500, 5000],
  recuperateOnDeath: [0.35, 0.7],
  guardOnDeath: [0.15, 0.45],
} as const;

export const perMinRange = (r: readonly [number, number] | readonly number[]) =>
  [r[0] / AVG_MATCH_MIN, r[1] / AVG_MATCH_MIN] as const;

export const winDiffColor = (diff: number) =>
  diff > 0 ? CC.win : diff < 0 ? CC.loss : CC.white;
