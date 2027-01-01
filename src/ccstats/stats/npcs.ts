/** Names of what the arenas do damage with, by BNpcName ID. */
const NAMES: Record<string, string> = {
  6091: 'Kageyama',
  11350: 'A tactical crystal',
  11351: 'A bomb core',
  11352: 'A turbulence',
  12278: 'A clockwork yojimbo',
  12279: 'A clockwork onmyoji',
  12317: 'A trick floor',
  12521: 'A sabotender',
  12522: 'A Red Sands antlion',
  12523: 'An acutender',
  12674: 'A geyser',
};

export const npcName = (id: number | string) => NAMES[id] ?? `NPC ${id}`;
