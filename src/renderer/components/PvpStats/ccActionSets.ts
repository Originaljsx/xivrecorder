/**
 * Related actions the Actions tab puts on one line: combos, follow-ups and
 * the second half of an action. The same list as ActionSet.cs in the plugin;
 * keep the two in step.
 */
import { PvpStatsActionSummary } from 'main/types';

/** Added to a status id, to tell it from an action. */
const STATUS = 1_000_000;

/** Name, icon, then each part: id, and whether its casts and hits count. */
export const ACTION_SETS: [string, number, number[][]][] = [
  [
    'Royal Authority Combo',
    9123,
    [
      [29058, 1, 1],
      [29059, 1, 1],
      [29060, 1, 1],
    ],
  ],
  [
    'Sepulchre Combo',
    9761,
    [
      [29061, 1, 1],
      [41428, 1, 1],
      [41429, 1, 1],
    ],
  ],
  [
    'Blade of Valor Combo',
    9589,
    [
      [29071, 1, 1],
      [29072, 1, 1],
      [29073, 1, 1],
    ],
  ],
  [
    "Storm's Path Combo",
    9135,
    [
      [29074, 1, 1],
      [29075, 1, 1],
      [29076, 1, 1],
    ],
  ],
  [
    'Souleater Combo',
    9146,
    [
      [29085, 1, 1],
      [29086, 1, 1],
      [29087, 1, 1],
    ],
  ],
  [
    'Shadowbringer',
    9594,
    [
      [29091, 1, 1],
      [29738, 1, 1],
    ],
  ],
  [
    'Torcleaver Combo',
    9768,
    [
      [41434, 1, 1],
      [41435, 1, 1],
      [41436, 1, 1],
    ],
  ],
  [
    'Salt and Darkness',
    9596,
    [
      [29095, 0, 0],
      [29096, 1, 1],
    ],
  ],
  [
    'Burst Strike Combo',
    9357,
    [
      [29098, 1, 1],
      [29099, 1, 1],
      [29100, 1, 1],
      [29101, 1, 1],
    ],
  ],
  [
    'Wicked Talon Combo',
    9366,
    [
      [29102, 1, 1],
      [29103, 1, 1],
      [29104, 1, 1],
    ],
  ],
  [
    'Continuation',
    9361,
    [
      [29107, 1, 1],
      [29108, 1, 1],
      [29109, 1, 1],
      [29110, 1, 1],
    ],
  ],
  [
    'Relentless Rush',
    9603,
    [
      [29130, 1, 0],
      [29557, 0, 1],
    ],
  ],
  [
    'Terminal Trigger',
    9604,
    [
      [29131, 1, 1],
      [29469, 0, 0],
    ],
  ],
  [
    'Fall Malefic',
    9616,
    [
      [29242, 1, 1],
      [29246, 1, 1],
    ],
  ],
  [
    'Aspected Benefic',
    9420,
    [
      [29243, 1, 1],
      [29247, 1, 1],
    ],
  ],
  [
    'Gravity II',
    9617,
    [
      [29244, 1, 1],
      [29248, 1, 1],
    ],
  ],
  [
    'Pneuma',
    9575,
    [
      [29260, 0, 1],
      [29706, 1, 1],
    ],
  ],
  [
    'Pouncing Coeurl Combo',
    9778,
    [
      [29475, 1, 1],
      [29476, 1, 1],
      [29477, 1, 1],
      [41444, 1, 1],
      [41445, 1, 1],
      [41446, 1, 1],
    ],
  ],
  [
    'Meteodrive',
    9646,
    [
      [29485, 1, 1],
      [1003175, 0, 0],
    ],
  ],
  [
    'Drakesbane Combo',
    9782,
    [
      [29486, 1, 1],
      [29487, 1, 1],
      [29488, 1, 1],
      [41449, 1, 1],
    ],
  ],
  [
    'Sky Shatter',
    9653,
    [
      [29498, 1, 1],
      [29499, 0, 0],
    ],
  ],
  [
    'Aeolian Edge Combo',
    9182,
    [
      [29500, 1, 1],
      [29501, 1, 1],
      [29502, 1, 1],
      [29517, 0, 0],
      [29518, 0, 0],
      [29519, 0, 0],
    ],
  ],
  [
    'Fuma Shuriken',
    9654,
    [
      [29505, 1, 1],
      [29521, 0, 0],
    ],
  ],
  [
    'Assassinate',
    9187,
    [
      [29503, 1, 1],
      [29520, 0, 0],
    ],
  ],
  [
    'Zesho Meppo',
    9784,
    [
      [41452, 1, 1],
      [41453, 0, 0],
    ],
  ],
  [
    'Fleeting Raiju Combo',
    9693,
    [
      [29510, 1, 1],
      [29707, 1, 1],
      [29522, 0, 0],
      [29708, 0, 0],
    ],
  ],
  [
    'Seiton Tenchu',
    9661,
    [
      [29515, 1, 1],
      [29516, 1, 1],
    ],
  ],
  [
    'Kasha Combo',
    9199,
    [
      [29523, 1, 1],
      [29524, 1, 1],
      [29525, 1, 1],
    ],
  ],
  [
    'Kaiten',
    9495,
    [
      [29526, 1, 1],
      [29527, 1, 1],
      [29528, 1, 1],
    ],
  ],
  [
    'Setsugekka',
    9786,
    [
      [41454, 1, 1],
      [41455, 1, 1],
    ],
  ],
  [
    'Namikiri',
    9663,
    [
      [29530, 1, 1],
      [29531, 1, 1],
    ],
  ],
  [
    'Infernal Slice Combo',
    9542,
    [
      [29538, 1, 1],
      [29539, 1, 1],
      [29540, 1, 1],
    ],
  ],
  [
    'Cross Reaping Combo',
    9546,
    [
      [29543, 1, 1],
      [29544, 1, 1],
    ],
  ],
  [
    'Death Warrant',
    9669,
    [
      [29549, 1, 1],
      [29603, 0, 0],
      [41457, 0, 0],
    ],
  ],
  [
    'Ravenous Bite Combo',
    9704,
    [
      [39157, 1, 1],
      [39159, 1, 1],
      [39161, 1, 1],
      [39158, 1, 1],
      [39160, 1, 1],
      [39163, 1, 1],
    ],
  ],
  [
    'Sanguine Feast Combo',
    9708,
    [
      [39166, 1, 1],
      [39167, 1, 1],
    ],
  ],
  [
    'Fourth Generation Combo',
    9712,
    [
      [39169, 1, 1],
      [39170, 1, 1],
      [39171, 1, 1],
      [39172, 1, 1],
    ],
  ],
  [
    "Serpent's Tail",
    9726,
    [
      [39174, 1, 1],
      [39175, 1, 1],
      [39176, 1, 1],
    ],
  ],
  [
    "Uncoiled Serpent's Tail",
    9723,
    [
      [39177, 1, 1],
      [39178, 1, 1],
    ],
  ],
  [
    "Serpent's Legacy",
    9721,
    [
      [39179, 1, 1],
      [39180, 1, 1],
      [39181, 1, 1],
      [39182, 1, 1],
    ],
  ],
  [
    'Backlash',
    9728,
    [
      [39186, 1, 1],
      [39187, 1, 1],
      [39188, 1, 1],
    ],
  ],
  [
    'Harmonic Arrow',
    9792,
    [
      [41464, 1, 1],
      [41465, 1, 1],
      [41466, 1, 1],
      [41964, 1, 1],
    ],
  ],
  [
    'Wildfire',
    9231,
    [
      [29409, 1, 0],
      [29410, 0, 1],
      [29411, 0, 1],
      [41470, 0, 0],
    ],
  ],
  [
    'Honing Ovation',
    9639,
    [
      [29423, 1, 1],
      [29424, 1, 1],
      [29425, 1, 1],
      [29426, 1, 1],
      [29427, 1, 1],
    ],
  ],
  [
    'Fountainfall Combo',
    9445,
    [
      [29416, 1, 1],
      [29417, 1, 1],
      [29418, 1, 1],
      [29419, 1, 1],
    ],
  ],
  [
    'Honing Dance',
    9638,
    [
      [29422, 1, 0],
      [29558, 0, 1],
    ],
  ],
  [
    'Saber Dance',
    9457,
    [
      [29420, 1, 1],
      [1002022, 0, 0],
    ],
  ],
  [
    'Starfall Dance',
    9637,
    [
      [29421, 1, 1],
      [1003161, 0, 0],
    ],
  ],
  [
    'Fan Dance',
    9640,
    [
      [29428, 1, 1],
      [1002052, 0, 0],
    ],
  ],
  [
    'Dance of the Dawn',
    9798,
    [
      [41472, 1, 1],
      [1004314, 0, 0],
    ],
  ],
  [
    'Fire IV Combo',
    9239,
    [
      [29649, 1, 1],
      [30896, 1, 1],
      [29650, 1, 1],
    ],
  ],
  [
    'Blizzard IV Combo',
    9240,
    [
      [29653, 1, 1],
      [30897, 1, 1],
      [29654, 1, 1],
    ],
  ],
  [
    'Enchanted Redoublement Combo',
    9265,
    [
      [41488, 1, 1],
      [41489, 1, 1],
      [41490, 1, 1],
    ],
  ],
  [
    'Water in Blue Combo',
    9734,
    [
      [39191, 1, 1],
      [39192, 1, 1],
      [39193, 1, 1],
    ],
  ],
  [
    'Thunder in Magenta Combo',
    9737,
    [
      [39194, 1, 1],
      [39195, 1, 1],
      [39196, 1, 1],
    ],
  ],
  [
    'Creature Motif',
    9754,
    [
      [39200, 1, 1],
      [39201, 1, 1],
      [39202, 1, 1],
      [39203, 1, 1],
    ],
  ],
  [
    'Living Muse',
    9755,
    [
      [39205, 1, 1],
      [39206, 1, 1],
      [39207, 1, 1],
      [39208, 1, 1],
    ],
  ],
  [
    'Living Portrait',
    9759,
    [
      [39782, 1, 1],
      [39783, 1, 1],
    ],
  ],
  [
    'Star Prism',
    9748,
    [
      [39216, 1, 1],
      [39217, 0, 1],
    ],
  ],
];

const PART_OF = new Map(
  ACTION_SETS.flatMap(([, , parts], set) =>
    parts.map(([id, casts, targets]) => [id, { set, casts, targets }] as const),
  ),
);

/** The parts of a set as an action or status id. */
export const setParts = (set: number) =>
  ACTION_SETS[set][2].map(([id]) =>
    id >= STATUS
      ? { id: id - STATUS, isStatus: true }
      : { id, isStatus: false },
  );

export const combineActions = (
  list: PvpStatsActionSummary[],
): PvpStatsActionSummary[] => {
  const out: PvpStatsActionSummary[] = [];
  const sets = new Map<number, PvpStatsActionSummary>();
  list.forEach((a) => {
    const part = a.isMedkit
      ? undefined
      : PART_OF.get(a.isStatus ? a.id + STATUS : a.id);
    if (!part) {
      out.push(a);
      return;
    }
    let sum = sets.get(part.set);
    if (!sum) {
      sum = {
        id: part.set,
        set: part.set,
        casts: 0,
        targets: 0,
        impacts: 0,
        damage: 0,
        heal: 0,
        statusHits: 0,
        statusMisses: 0,
      };
      sets.set(part.set, sum);
      out.push(sum);
    }
    if (part.casts) sum.casts += a.casts;
    if (part.targets) sum.targets += a.targets;
    sum.impacts += a.impacts;
    sum.damage += a.damage;
    sum.heal += a.heal;
    sum.statusHits += a.statusHits;
    sum.statusMisses += a.statusMisses;
  });
  return out;
};
