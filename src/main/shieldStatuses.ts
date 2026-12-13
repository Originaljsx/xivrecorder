/**
 * Status ids that are damage-absorbing barriers.
 *
 * Generated from the game's Status sheet (via XIVAPI): every status whose
 * description says it is nullifying, absorbing or preventing damage, e.g.
 * "A magicked barrier is nullifying damage." Statuses that only reduce
 * damage, or that feed a barrier without being one (Haimatinon), are not
 * included. Regenerate after a patch that adds jobs or PvP actions; shields
 * from statuses missing here are still counted, with the caster taken from
 * the action instead.
 */
const SHIELD_STATUSES: ReadonlySet<number> = new Set([
  151, 168, 169, 297, 359, 426, 488, 683, 726, 727, 777, 837, 1178, 1218, 1308,
  1331, 1362, 1404, 1457, 1615, 1880, 1889, 1898, 1917, 1918, 1921, 1936, 1989,
  1993, 1997, 2011, 2012, 2033, 2040, 2043, 2071, 2114, 2168, 2169, 2179, 2183,
  2596, 2597, 2607, 2608, 2609, 2612, 2613, 2680, 2697, 2702, 2761, 2791, 2793,
  2844, 2861, 2865, 2866, 2869, 3012, 3026, 3031, 3044, 3047, 3048, 3049, 3050,
  3086, 3087, 3097, 3098, 3100, 3109, 3110, 3156, 3164, 3173, 3181, 3186, 3199,
  3200, 3221, 3224, 3234, 3235, 3236, 3365, 3405, 3422, 3546, 3686, 3687, 3751,
  3830, 3892, 3903, 3951, 3988, 4036, 4037, 4039, 4040, 4097, 4114, 4115, 4243,
  4253, 4294, 4320, 4330, 4443, 4481, 4623, 4788, 4800, 4840, 4965, 5319, 5320,
]);

/**
 * Which barrier a hit eats first when a player has several, highest
 * priority first. The game does not use them up in the order they were
 * applied: like PvE, each barrier has a fixed place in the queue.
 *
 * This order was measured, not taken from game data. In about 4,100 cases
 * from logged PvP matches (Nov-Dec 2026) where one barrier broke while
 * another was still up, the one that broke was the older of the two only
 * 53% of the time, while a single fixed order explains 94% of them (e.g.
 * Shade Shift before Huton 147 times to 0). Barriers seen only a handful of
 * times are placed roughly; any not listed are used after these, oldest
 * first.
 */
export const SHIELD_PRIORITY: readonly number[] = [
  4320, // Forte
  4115, // Tempera Grassa
  1308, // Blackest Night
  4097, // Armored Scales
  2861, // Crest of Time Borrowed
  4114, // Tempera Coat
  3109, // Eukrasian Diagnosis
  3110, // Haima
  3173, // Thunderclap
  3156, // Aether Mortar
  3097, // Seraphic Veil
  3164, // Honing Ovation
  3047, // Hypervelocity
  3048, // Jugular Rip
  4330, // Epicycle
  4481, // Stoneskin II
  3098, // Consolation
  3199, // Ogi Namikiri
  3234, // Enchanted Riposte
  3049, // Abdomen Tear
  3050, // Eye Gouge
  3751, // Needle Veil
  4294, // Fated Brand
  2011, // Shade Shift
  3200, // Kaeshi: Namikiri
  3181, // Sky Shatter
  3086, // Aquaveil
  3031, // Stem the Tide
  3235, // Enchanted Zwerchhau
  3026, // Holy Sheltron
  3221, // Burst
  3236, // Enchanted Redoublement
  3100, // Nocturnal Benefic
  3087, // Galvanize
  3224, // Radiant Aegis
  3186, // Huton
];

export default SHIELD_STATUSES;
