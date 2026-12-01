/**
 * Static lookup tables and formatting helpers for PvpStats (CCStats) data.
 * Matches IDs and naming from https://github.com/wrath16/PvpStats.
 */
import {
  PvpStatsMatch,
  PvpStatsPlayer,
  PvpStatsRank,
  RendererVideo,
} from 'main/types';

export interface LimitBreakInfo {
  name: string;
  job: string;
}

/** All Crystalline Conflict PvP Limit Break action IDs from PvpStats ActionEnums.cs. */
export const LIMIT_BREAK_INFO: Record<number, LimitBreakInfo> = {
  29069: { name: 'Phalanx', job: 'PLD' },
  29083: { name: 'Primal Scream', job: 'WAR' },
  29097: { name: 'Eventide', job: 'DRK' },
  29130: { name: 'Relentless Rush', job: 'GNB' },
  29131: { name: 'Terminal Trigger', job: 'GNB' },
  29469: { name: 'Terminal Trigger', job: 'GNB' },
  29230: { name: 'Afflatus Purgation', job: 'WHM' },
  41502: { name: 'Seraphism', job: 'SCH' },
  29255: { name: 'Celestial River', job: 'AST' },
  29266: { name: 'Mesotes', job: 'SGE' },
  29267: { name: 'Mesotes', job: 'SGE' },
  29485: { name: 'Meteodrive', job: 'MNK' },
  29497: { name: 'Sky High', job: 'DRG' },
  29498: { name: 'Sky Shatter', job: 'DRG' },
  29499: { name: 'Sky Shatter', job: 'DRG' },
  29515: { name: 'Seiton Tenchu', job: 'NIN' },
  29516: { name: 'Seiton Tenchu', job: 'NIN' },
  29537: { name: 'Zantetsuken', job: 'SAM' },
  29553: { name: 'Tenebrae Lemurum', job: 'RPR' },
  39190: { name: 'World-swallower', job: 'VPR' },
  29401: { name: 'Final Fantasia', job: 'BRD' },
  29415: { name: "Marksman's Spite", job: 'MCH' },
  29432: { name: 'Contradance', job: 'DNC' },
  29662: { name: 'Soul Resonance', job: 'BLM' },
  29673: { name: 'Summon Bahamut', job: 'SMN' },
  29675: { name: 'Megaflare', job: 'SMN' },
  29678: { name: 'Summon Phoenix', job: 'SMN' },
  29680: { name: 'Everlasting Flight', job: 'SMN' },
  41498: { name: 'Southern Cross', job: 'RDM' },
  39215: { name: 'Advent of Chocobastion', job: 'PCT' },
};

/** Common PvP key action names from PvpStats ActionEnums.cs. */
export const KEY_ACTION_NAMES: Record<number, string> = {
  29054: 'Guard',
  29735: 'Guard (Break)',
  29055: 'Standard-issue Elixir',
  29056: 'Purify',
  29057: 'Sprint',
  29711: 'Recuperate',
  29066: 'Guardian',
  3000001: 'Medicine Kits',
};

/** Known PvP status names from PvpStats ActionEnums.cs. */
export const PVP_STATUS_NAMES: Record<number, string> = {
  895: 'Invincible',
  1343: 'Stun',
  1344: 'Heavy',
  1345: 'Bind',
  1347: 'Silence',
  1348: 'Sleep',
  3054: 'Guard',
  3673: 'Guard Broken',
  3248: 'Resilience (Purify)',
  2413: 'Covered',
  4352: 'Covered',
  1302: 'Hallowed Ground',
  3210: 'Phalanx',
  1303: 'Inner Release',
  3185: 'Thrill of Battle',
  3021: 'Unguarded',
  1306: 'Sole Survivor',
  3039: 'Undead Redemption',
  3051: 'Nebula',
  3052: 'Relentless Rush',
  3053: 'Shrapnel',
  3085: 'Miracle of Nature',
  3105: 'Celestial River',
  3106: 'Celestial Tide',
  3119: 'Mesotes',
  3174: 'Meteodrive',
  3120: 'Lype',
  2995: 'Blackfeather',
  3518: 'Mini',
  3026: 'Holy Sheltron',
  3188: 'Shield Oath',
  3025: 'Sacred Claim',
  4283: 'Shield Smite',
  3029: 'Onslaught',
  3030: 'Bloodwhetting',
  3256: 'Orogeny',
  3037: 'Salted Earth (Heal)',
  3038: 'Salted Earth (Dmg)',
  3042: 'No Mercy',
  4295: 'Heart of Corundum',
  4296: 'Catharsis of Corundum',
};

export const getLimitBreakName = (actionId: number): string => {
  return LIMIT_BREAK_INFO[actionId]?.name ?? `Limit Break #${actionId}`;
};

export const getActionDisplayName = (
  id: number,
  isStatus?: boolean,
  isMedkit?: boolean,
): string => {
  if (isMedkit || id === 3000001) return 'Medicine Kits';
  if (isStatus) return PVP_STATUS_NAMES[id] ?? `Status #${id}`;
  if (LIMIT_BREAK_INFO[id]) return `${LIMIT_BREAK_INFO[id].name} (LB)`;
  if (KEY_ACTION_NAMES[id]) return KEY_ACTION_NAMES[id];
  return `Action #${id}`;
};

export const ARENA_DISPLAY_NAMES: Record<string, string> = {
  Palaistra: 'The Palaistra',
  VolcanicHeart: 'The Volcanic Heart',
  CloudNine: 'Cloud Nine',
  ClockworkCastleTown: 'Clockwork Castletown',
  RedSands: 'The Red Sands',
  BaysideBattleground: 'Bayside Battleground',
  ArcheiaHarmonias: 'Archeia Harmonias',
};

export const getArenaDisplayName = (arena?: string): string => {
  if (!arena) return 'Unknown Arena';
  return ARENA_DISPLAY_NAMES[arena] ?? arena;
};

export const getSpecialEventLabel = (arena?: string): string => {
  switch (arena) {
    case 'VolcanicHeart':
      return 'Igneous matter spews forth!';
    case 'CloudNine':
      return 'The winds whip and churn!';
    case 'ClockworkCastleTown':
      return 'The pneumatic parade is underway!';
    case 'RedSands':
      return 'The desert heat intensifies!';
    default:
      return 'Special map event occurred';
  }
};

export const RANK_TIER_ORDER: Record<string, number> = {
  None: 0,
  Bronze: 1,
  Silver: 2,
  Gold: 3,
  Platinum: 4,
  Diamond: 5,
  Crystal: 6,
  Omega: 7,
  Ultima: 8,
};

export const formatRank = (rank?: PvpStatsRank): string => {
  if (!rank || !rank.tier || rank.tier === 'None') return '';
  if (rank.credit > 0 || ['Crystal', 'Omega', 'Ultima'].includes(rank.tier)) {
    return `${rank.tier} (${rank.credit.toLocaleString()})`;
  }
  const riser = rank.riser > 0 ? ` ${rank.riser}` : '';
  const stars = rank.stars > 0 ? ` ${'★'.repeat(rank.stars)}` : '';
  return `${rank.tier}${riser}${stars}`;
};

export const formatPlayerRank = (tier?: string, riser?: number): string => {
  if (!tier || tier === 'None') return '';
  if (['Crystal', 'Omega', 'Ultima'].includes(tier)) return tier;
  return riser && riser > 0 ? `${tier} ${riser}` : tier;
};

export const formatCompactNumber = (n: number | undefined): string => {
  if (n === undefined) return '-';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  return n.toLocaleString();
};

export const formatFullNumber = (n: number | undefined): string => {
  if (n === undefined) return '-';
  return Math.round(n).toLocaleString();
};

export const formatSecMmSs = (s: number | undefined): string => {
  if (s === undefined || Number.isNaN(s)) return '-';
  const sign = s < 0 ? '-' : '';
  const abs = Math.max(0, Math.round(Math.abs(s)));
  const m = Math.floor(abs / 60);
  const r = abs % 60;
  return `${sign}${m}:${String(r).padStart(2, '0')}`;
};

export const getAllPlayers = (match: PvpStatsMatch): PvpStatsPlayer[] => [
  ...(match.teams.Astra?.players ?? []),
  ...(match.teams.Umbra?.players ?? []),
];

export const findPlayerInMatch = (
  match: PvpStatsMatch,
  playerName: string,
): PvpStatsPlayer | undefined => {
  return getAllPlayers(match).find((p) => p.name === playerName);
};

export const isMatchWin = (match: PvpStatsMatch): boolean | undefined => {
  if (!match.localTeam || match.winner === 'Unknown') return undefined;
  return match.winner === match.localTeam;
};

export const getLocalPlayerStats = (
  match: PvpStatsMatch,
): PvpStatsPlayer | undefined => {
  if (!match.localPlayer) return undefined;
  return getAllPlayers(match).find(
    (p) => `${p.name} ${p.world}`.trim() === match.localPlayer,
  );
};

/**
 * Find an XIV Recorder video that corresponds to a PvpStats match
 * (matching by linked ID first, then by start time within 2 min + territory).
 */
export const findMatchingVideoForMatch = (
  match: PvpStatsMatch,
  videos: RendererVideo[],
): RendererVideo | undefined => {
  const byId = videos.find((v) => v.pvpStats?.id === match.id);
  if (byId) return byId;

  const mStart = match.matchStart ?? match.dutyStart;
  if (!mStart) return undefined;

  let best: RendererVideo | undefined;
  let bestDelta = Number.POSITIVE_INFINITY;

  for (const v of videos) {
    const vStart = v.date ?? v.start;
    if (!vStart) continue;
    if (v.zoneID && match.territoryId && v.zoneID !== match.territoryId) {
      continue;
    }
    const delta = Math.abs(vStart - mStart);
    if (delta <= 2 * 60 * 1000 && delta < bestDelta) {
      best = v;
      bestDelta = delta;
    }
  }

  return best;
};
