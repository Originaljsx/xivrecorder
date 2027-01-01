/**
 * Actions grouped on one line in the Actions tab. Keep in sync with
 * ActionSet.cs in the plugin.
 */
import { noSums } from '../data/timeline';
import { t } from '../lang';
import type { ActionSummary, ActionSums } from '../types';

type ActionSet = { name: string; icon: number; parts: number[] };

const SETS: [name: string, icon: number, parts: number[]][] = [
  ['Royal Authority Combo', 9123, [29058, 29059, 29060]],
  ['Sepulchre Combo', 9761, [29061, 41428, 41429]],
  ['Blade of Valor Combo', 9589, [29071, 29072, 29073]],
  ["Storm's Path Combo", 9135, [29074, 29075, 29076]],
  ['Souleater Combo', 9146, [29085, 29086, 29087]],
  ['Shadowbringer', 9594, [29091, 29738]],
  ['Torcleaver Combo', 9768, [41434, 41435, 41436]],
  ['Salt and Darkness', 9596, [29095, 29096]],
  ['Burst Strike Combo', 9357, [29098, 29099, 29100, 29101]],
  ['Wicked Talon Combo', 9366, [29102, 29103, 29104]],
  ['Continuation', 9361, [29107, 29108, 29109, 29110]],
  ['Relentless Rush', 9603, [29130, 29557]],
  ['Terminal Trigger', 9604, [29131, 29469]],
  ['Fall Malefic', 9616, [29242, 29246]],
  ['Aspected Benefic', 9420, [29243, 29247]],
  ['Gravity II', 9617, [29244, 29248]],
  ['Pneuma', 9575, [29260, 29706]],
  ['Pouncing Coeurl Combo', 9778, [29475, 29476, 29477, 41444, 41445, 41446]],
  ['Meteodrive', 9646, [29485, -3175]],
  ['Drakesbane Combo', 9782, [29486, 29487, 29488, 41449]],
  ['Sky Shatter', 9653, [29498, 29499]],
  ['Aeolian Edge Combo', 9182, [29500, 29501, 29502, 29517, 29518, 29519]],
  ['Fuma Shuriken', 9654, [29505, 29521]],
  ['Assassinate', 9187, [29503, 29520]],
  ['Zesho Meppo', 9784, [41452, 41453]],
  ['Fleeting Raiju Combo', 9693, [29510, 29707, 29522, 29708]],
  ['Seiton Tenchu', 9661, [29515, 29516]],
  ['Kasha Combo', 9199, [29523, 29524, 29525]],
  ['Kaiten', 9495, [29526, 29527, 29528]],
  ['Setsugekka', 9786, [41454, 41455]],
  ['Namikiri', 9663, [29530, 29531]],
  ['Infernal Slice Combo', 9542, [29538, 29539, 29540]],
  ['Cross Reaping Combo', 9546, [29543, 29544]],
  ['Death Warrant', 9669, [29549, 29603, 41457]],
  ['Ravenous Bite Combo', 9704, [39157, 39159, 39161, 39158, 39160, 39163]],
  ['Sanguine Feast Combo', 9708, [39166, 39167]],
  ['Fourth Generation Combo', 9712, [39169, 39170, 39171, 39172]],
  ["Serpent's Tail", 9726, [39174, 39175, 39176]],
  ["Uncoiled Serpent's Tail", 9723, [39177, 39178]],
  ["Serpent's Legacy", 9721, [39179, 39180, 39181, 39182]],
  ['Backlash', 9728, [39186, 39187, 39188]],
  ['Harmonic Arrow', 9792, [41464, 41465, 41466, 41964]],
  ['Wildfire', 9231, [29409, 29410, 29411, 41470]],
  ['Honing Ovation', 9639, [29423, 29424, 29425, 29426, 29427]],
  ['Fountainfall Combo', 9445, [29416, 29417, 29418, 29419]],
  ['Honing Dance', 9638, [29422, 29558]],
  ['Saber Dance', 9457, [29420, -2022]],
  ['Starfall Dance', 9637, [29421, -3161]],
  ['Fan Dance', 9640, [29428, -2052]],
  ['Dance of the Dawn', 9798, [41472, -4314]],
  ['Fire IV Combo', 9239, [29649, 30896, 29650]],
  ['Blizzard IV Combo', 9240, [29653, 30897, 29654]],
  ['Enchanted Redoublement Combo', 9265, [41488, 41489, 41490]],
  ['Water in Blue Combo', 9734, [39191, 39192, 39193]],
  ['Thunder in Magenta Combo', 9737, [39194, 39195, 39196]],
  ['Creature Motif', 9754, [39200, 39201, 39202, 39203]],
  ['Living Muse', 9755, [39205, 39206, 39207, 39208]],
  ['Living Portrait', 9759, [39782, 39783]],
  ['Star Prism', 9748, [39216, 39217]],
];

const nameOf = (name: string) =>
  name.endsWith(' Combo') ? t('{0} Combo', t(name.slice(0, -6))) : t(name);

/** Status ids are negative. */
export const actionSets: ActionSet[] = SETS.map(([name, icon, parts]) => ({
  name: nameOf(name),
  icon,
  parts,
}));

/** The other parts count their casts. */
const NO_CASTS = new Set([
  -4314, -3175, -3161, -2052, -2022, 29095, 29260, 29410, 29411, 29469, 29499,
  29517, 29518, 29519, 29520, 29521, 29522, 29557, 29558, 29603, 29708, 39217,
  41453, 41457, 41470,
]);
/** The other parts count their hits. */
const NO_HITS = new Set([
  -4314, -3175, -3161, -2052, -2022, 29095, 29130, 29409, 29422, 29469, 29499,
  29517, 29518, 29519, 29520, 29521, 29522, 29603, 29708, 41453, 41457, 41470,
]);

const setOf = new Map(
  actionSets.flatMap(({ parts }, set) => parts.map((id) => [id, set])),
);

const addSums = (to: ActionSums, from: ActionSums, countHits: boolean) => {
  if (countHits) to.targets += from.targets;
  to.damage += from.damage;
  to.heal += from.heal;
  to.mpDrain += from.mpDrain;
  to.mpGain += from.mpGain;
  to.statusHits += from.statusHits;
  to.statusMisses += from.statusMisses;
};

export const combineActions = (actions: ActionSummary[]) => {
  const combined = new Map<string, ActionSummary>();
  for (const action of actions) {
    const id = action.isStatus ? -action.id : action.id;
    const set = action.isMedkit || action.isUnknown ? undefined : setOf.get(id);
    if (set === undefined) {
      combined.set(actionKey(action), action);
      continue;
    }
    const sum = combined.get(`set${set}`) ?? {
      id: set,
      set,
      casts: 0,
      on: {},
      ...noSums(),
    };
    combined.set(`set${set}`, sum);
    if (!NO_CASTS.has(id)) sum.casts += action.casts;
    const countHits = !NO_HITS.has(id);
    addSums(sum, action, countHits);
    for (const [name, theirs] of Object.entries(action.on)) {
      const on = (sum.on[name] ??= { ...noSums(), uses: 0 });
      addSums(on, theirs, countHits);
      on.uses = (on.uses ?? 0) + (theirs.targets || action.casts);
    }
  }
  return [...combined.values()];
};

export const actionKey = ({
  id,
  set,
  isStatus,
  isMedkit,
  isUnknown,
}: ActionSummary) => {
  if (set !== undefined) return `set${set}`;
  if (isStatus) return `status${id}`;
  if (isUnknown) return 'unknown';
  return isMedkit ? 'medkit' : `action${id}`;
};
