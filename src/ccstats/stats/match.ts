/** Colors and formats from the PvpStats plugin. */
import { lang, t } from '../lang';
import type {
  Match,
  MatchPlayer,
  MatchTimeline,
  Rank,
  TeamName,
} from '../types';
import { getSettings, type ColorKey } from './settings';

export const CC = {
  white: '#ffffff',
  grey: '#b3b3b3',
  grey3: '#808080',
  yellow: '#ffff66',
  orange: '#ffb500',
  red: '#ff0000',
};

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export const withAlpha = (hex: string, alpha: number) => {
  return `rgba(${rgb(hex).join(', ')}, ${alpha})`;
};

export const TEAMS = ['Astra', 'Umbra'] as const;

export const ROLES = ['TANK', 'HEALER', 'MELEE', 'RANGED', 'CASTER'] as const;
type Role = (typeof ROLES)[number];

const ROLE_COLORS: Record<Role, ColorKey> = {
  TANK: 'tank',
  HEALER: 'healer',
  MELEE: 'melee',
  RANGED: 'ranged',
  CASTER: 'caster',
};

type Job = { abbr: string; name: string; role: Role; icon: number };

const job = (abbr: string, name: string, role: Role, icon: number): Job => ({
  abbr,
  name,
  role,
  icon,
});

/** Same order as in the plugin. */
export const JOBS = [
  job('PLD', 'Paladin', 'TANK', 62119),
  job('WAR', 'Warrior', 'TANK', 62121),
  job('DRK', 'Dark Knight', 'TANK', 62132),
  job('GNB', 'Gunbreaker', 'TANK', 62137),
  job('WHM', 'White Mage', 'HEALER', 62124),
  job('SCH', 'Scholar', 'HEALER', 62128),
  job('AST', 'Astrologian', 'HEALER', 62133),
  job('SGE', 'Sage', 'HEALER', 62140),
  job('MNK', 'Monk', 'MELEE', 62120),
  job('DRG', 'Dragoon', 'MELEE', 62122),
  job('NIN', 'Ninja', 'MELEE', 62130),
  job('SAM', 'Samurai', 'MELEE', 62134),
  job('RPR', 'Reaper', 'MELEE', 62139),
  job('VPR', 'Viper', 'MELEE', 62141),
  job('BRD', 'Bard', 'RANGED', 62123),
  job('MCH', 'Machinist', 'RANGED', 62131),
  job('DNC', 'Dancer', 'RANGED', 62138),
  job('BLM', 'Black Mage', 'CASTER', 62125),
  job('SMN', 'Summoner', 'CASTER', 62127),
  job('RDM', 'Red Mage', 'CASTER', 62135),
  job('PCT', 'Pictomancer', 'CASTER', 62142),
];

const jobIndex = new Map(JOBS.map((j, i) => [j.abbr, i]));

export const jobOrder = (abbr = '') => jobIndex.get(abbr.toUpperCase()) ?? 99;
export const getJob = (abbr?: string) => JOBS[jobOrder(abbr)];
export const jobName = (abbr: string) => {
  const job = getJob(abbr);
  return job ? t(job.name) : t(abbr);
};

export const jobColor = (abbr?: string) => {
  const role = getJob(abbr)?.role;
  return role ? getSettings().colors[ROLE_COLORS[role]] : CC.white;
};

/** "Name World" */
export const aliasOf = (p: { name: string; world: string }) =>
  `${p.name} ${p.world}`.trim();

export const teamPlayers = (m: Match, team: TeamName) =>
  m.teams[team]?.players ?? [];

export const matchPlayers = (m: Match) =>
  TEAMS.flatMap((team) => teamPlayers(m, team));

export const isLocal = (m: Match, p: MatchPlayer) =>
  aliasOf(p) === m.localPlayer;

export const localPlayer = (m: Match) =>
  matchPlayers(m).find((p) => isLocal(m, p));

/** By "Name World" or just the name. */
export const findPlayer = (m: Match, name: string) =>
  matchPlayers(m).find((p) => aliasOf(p) === name) ??
  matchPlayers(m).find((p) => p.name === name);

export const hasScores = (m: Match) =>
  matchPlayers(m).some((p) => p.kills !== undefined);

export const matchTime = (m: Match) => m.dutyStart ?? m.matchStart ?? 0;

/** On the PC's clock. */
export const startOfMatch = (m: Match) => m.matchStart ?? m.dutyStart ?? 0;

/** Seconds. */
export const matchDuration = (m: Match) =>
  m.matchStart && m.matchEnd ? (m.matchEnd - m.matchStart) / 1000 : m.duration;

export const matchResult = ({ winner, localTeam }: Match, team = localTeam) => {
  if (!team || winner === 'Unknown') return 'OTHER';
  return winner === team ? 'WIN' : 'LOSS';
};

export const resultColor = (m: Match) => {
  const { win, loss, other } = getSettings().colors;
  if (!m.localTeam) return CC.white;
  return { WIN: win, LOSS: loss, OTHER: other }[matchResult(m)];
};

export const resultText = (m: Match) => {
  const result = matchResult(m);
  if (!m.localTeam) return 'N/A';
  return result === 'OTHER' ? '???' : t(result);
};

export const teamColor = (localTeam: TeamName = 'Astra', team?: TeamName) => {
  if (!team) return CC.grey;
  const { playerTeam, enemyTeam } = getSettings().colors;
  return team === localTeam ? playerTeam : enemyTeam;
};

export const ARENA_NAMES: Partial<Record<string, string>> = {
  Palaistra: 'The Palaistra',
  VolcanicHeart: 'The Volcanic Heart',
  CloudNine: 'Cloud Nine',
  ClockworkCastleTown: 'Clockwork Castletown',
  RedSands: 'The Red Sands',
  BaysideBattleground: 'Bayside Battleground',
  ArcheiaHarmonias: 'Archeia Harmonias',
};

/** ACT's log only has it with OverlayPlugin, and the game while the app is open. */
export const NO_CRYSTAL =
  "This log doesn't have the crystal's position, so it isn't shown.";

/** The log of some matches doesn't have where the crystal was. */
export const hasCrystal = (timeline: MatchTimeline | undefined) =>
  Boolean(timeline?.crystalPosition.length);

export const percent = (progress: number | undefined, unit = '') =>
  progress === undefined ? '–' : `${progress.toFixed(1)}${unit}`;

export const arenaName = (arena = 'Unknown') => t(ARENA_NAMES[arena] ?? arena);

const hasCredit = (tier: string) =>
  ['Crystal', 'Omega', 'Ultima'].includes(tier);

export const rankString = (rank?: Rank) => {
  if (!rank) return '';
  const { tier, riser, stars, credit } = rank;
  const name = tier === 'None' ? '' : t(tier);
  if (hasCredit(tier)) return `${name}   ${credit}`;
  const filled = '★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars));
  return `${name}${riser ? ` ${riser}   ` : ''}${filled}`.trim();
};

export const playerRankString = ({ rankTier, rankRiser }: MatchPlayer) => {
  if (!rankTier || rankTier === 'None') return '';
  return rankRiser && !hasCredit(rankTier)
    ? `${t(rankTier)} ${rankRiser}`
    : t(rankTier);
};

/** Lowest first. Every riser is 3 stars, and every star 100 credit. */
const RISERS: [tier: string, risers: number][] = [
  ['None', 1],
  ['Bronze', 3],
  ['Silver', 3],
  ['Gold', 4],
  ['Platinum', 4],
  ['Diamond', 5],
];

/** Ranks below Crystal are negative. */
export const totalCredit = ({ tier, riser, stars, credit }: Rank) => {
  if (hasCredit(tier)) return credit;
  const index = RISERS.findIndex(([name]) => name === tier);
  const risersLeft = RISERS.slice(Math.max(0, index)).reduce(
    (sum, [, risers]) => sum + risers,
    0,
  );
  const risersDone = riser ? (RISERS[index]?.[1] ?? 0) - riser : 0;
  return ((risersLeft - risersDone) * 3 - stars) * -100;
};

const pad = (n: number) => String(n).padStart(2, '0');

export const timeSpan = (seconds = NaN) => {
  if (Number.isNaN(seconds)) return '';
  const total = Math.floor(Math.abs(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  return [
    seconds < 0 ? '-' : '',
    h ? `${h}:${pad(m)}` : m,
    `:${pad(total % 60)}`,
  ].join('');
};

/** Nothing shows a match without one. */
export const hasWinner = ({ winner }: Match) => winner !== 'Unknown';

export const pct = (v: number, digits = 1) =>
  Number.isFinite(v) ? `${(v * 100).toFixed(digits)}%` : '';

export const num = (v = NaN, digits = 0) =>
  Number.isFinite(v) ? v.toFixed(digits) : '';

export const localDateTime = (ms?: number) => {
  if (!ms) return '';
  const d = new Date(ms);
  const date = [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())];
  return `${date.join('-')} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const LOCALE = lang === 'ja' ? 'ja-JP' : 'en-US';

export const localDateTimeLong = (ms?: number) =>
  ms
    ? new Date(ms)
        .toLocaleString(LOCALE)
        .replace(',', '')
        .replace('\u202f', ' ')
    : '';

const clamp01 = (n: number) => Math.max(0, Math.min(1, n || 0));

export type Range = readonly [low: number, high: number];

/** From the low color to the high one, as bright as it can be. */
export const colorScale = (v: number, [low, high]: Range, invert = false) => {
  const { colors, colorScaleStats } = getSettings();
  if (!colorScaleStats || Number.isNaN(v)) return CC.white;
  const share = clamp01((v - low) / (high - low));
  const to = rgb(colors.statHigh);
  const mixed = rgb(colors.statLow).map(
    (from, i) => from + ((to[i] ?? 0) - from) * (invert ? 1 - share : share),
  );
  const brightest = Math.max(...mixed) || 1;
  return `rgb(${mixed.map((n) => Math.round((n / brightest) * 255)).join(', ')})`;
};

export const winDiffColor = (diff: number) => {
  if (diff === 0) return CC.white;
  const { win, loss } = getSettings().colors;
  return diff > 0 ? win : loss;
};

/** "Firstname L." */
export const shortName = (name: string) => {
  const [first = '', last] = name.split(' ');
  return last ? `${first} ${last[0]}.` : first;
};
