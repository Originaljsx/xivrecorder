type Arena = { name: string; model: string; custom: boolean };

/** [name, file name of the model on the website, territory, custom territory] */
const ARENAS: [string, string, number, number][] = [
  ['The Palaistra', 'Palaistra', 1032, 1058],
  ['The Volcanic Heart', 'VolcanicHeart', 1033, 1059],
  ['Cloud Nine', 'CloudNine', 1034, 1060],
  ['Clockwork Castletown', 'ClockworkCastleTown', 1116, 1117],
  ['The Red Sands', 'RedSands', 1138, 1139],
  ['Bayside Battleground', 'BaysideBattleground', 1293, 1294],
  ['Archeia Harmonias', 'ArcheiaHarmonias', 1357, 1358],
];

/** By territory id. */
export const arenas: Partial<Record<number, Arena>> = Object.fromEntries(
  ARENAS.flatMap(([name, model, id, customId]): [number, Arena][] => [
    [id, { name, model, custom: false }],
    [customId, { name, model, custom: true }],
  ]),
);

/** The other models on the website. */
export const replayModels = [
  'crystal',
  'yojimbo',
  'onmyoji',
  'antlion',
  'sabotender',
  'acutender',
  'bomb',
  'bomborb',
  'feather',
  'tornado',
  'swiftorb',
  'gold',
  'geyser',
  'chocobastion',
  'mesotesfx',
  'doton',
  'saltbluefx',
  'saltredfx',
  'seraph',
  'bishop',
  'contradance',
  'skyhigh',
  'skyshatter',
  'relentlessrush',
  'terminaltrigger',
  'tenebraelemurum',
  'celestialriver',
  'bahamut',
  'megaflare',
  'phoenix',
  'everlastingflight',
  'phalanx',
  'primalscream',
  'eventide',
  'purgation',
  'seraphism',
  'meteodrive',
  'seitontenchu',
  'zantetsuken',
  'worldswallower',
  'marksmansspite',
  'finalfantasia',
  'soulresonance',
  'southerncross',
];

type Job = { abbreviation: string; role: 'tank' | 'healer' | 'dps' };

const jobs = (role: Job['role'], ids: Record<string, number>) =>
  Object.entries(ids).map(([abbreviation, id]): [number, Job] => [
    id,
    { abbreviation, role },
  ]);

/** By ClassJob id. */
export const ffxivJobs: Partial<Record<number, Job>> = Object.fromEntries([
  ...jobs('tank', { PLD: 19, WAR: 21, DRK: 32, GNB: 37 }),
  ...jobs('healer', { WHM: 24, SCH: 28, AST: 33, SGE: 40 }),
  ...jobs('dps', { MNK: 20, DRG: 22, NIN: 30, SAM: 34, RPR: 39, VPR: 41 }),
  ...jobs('dps', { BRD: 23, MCH: 31, DNC: 38 }),
  ...jobs('dps', { BLM: 25, SMN: 27, RDM: 35, PCT: 42, BLU: 36 }),
]);

export const projectUrl = 'https://github.com/Originaljsx/xivrecorder';

/** Also used for game-only audio capture. */
export const ffxivExecutable = 'ffxiv_dx11.exe';

/**
 * OBS window string ("title:class:executable"). With executable priority only
 * the last part has to match, so this works before the game is running.
 */
export const ffxivAudioWindow = `FINAL FANTASY XIV:FFXIVGAME:${ffxivExecutable}`;

/** Bit flags in OBS. Most players only play track 1. */
export const obsAudioTracks = [1, 2, 4, 8, 16, 32];
export const defaultAudioTrack = 1;

/** For OBS. */
export const obsResolutions = [
  '1024x768',
  '1152x864',
  '1176x664',
  '1280x720',
  '1280x768',
  '1280x800',
  '1280x960',
  '1280x1024',
  '1360x768',
  '1366x768',
  '1440x900',
  '1440x1080',
  '1600x900',
  '1600x1024',
  '1600x1200',
  '1680x1050',
  '1768x992',
  '1920x1080',
  '1920x1200',
  '2560x1080',
  '2560x1440',
  '2560x1600',
  '3440x1440',
  '3840x1080',
  '3840x1600',
  '3840x2160',
];
