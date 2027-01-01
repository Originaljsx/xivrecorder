/** Characters that count as one player, from the settings. */
import { getSettings, type PlayerLink, type Settings } from './settings';

const addLinks = (links: PlayerLink[]) => {
  const mains = new Map<string, string>();
  for (const { main, linked } of links.filter((link) => !link.isUnlink)) {
    const next = mains.get(main);
    if (!mains.has(linked)) mains.set(linked, main);
    if (next === linked) mains.delete(main);
  }
  for (const { main, linked } of links.filter((link) => link.isUnlink)) {
    if (mains.get(linked) === main) mains.delete(linked);
    if (mains.get(main) === linked) mains.delete(main);
  }
  return mains;
};

/** Follows links to links. */
const mainOf = (alias: string, mains: Map<string, string>) => {
  const seen = new Set([alias]);
  let main = alias;
  for (;;) {
    const next = mains.get(main);
    if (!next || seen.has(next)) return main;
    seen.add(next);
    main = next;
  }
};

const build = ({ playerLinking, manualLinking, links }: Settings) => {
  if (!playerLinking || !manualLinking) return new Map<string, string>();
  const mains = addLinks(links);
  return new Map([...mains.keys()].map((k) => [k, mainOf(k, mains)]));
};

let builtFrom: Settings | undefined;
let linked = new Map<string, string>();

const current = () => {
  const settings = getSettings();
  if (settings !== builtFrom) {
    builtFrom = settings;
    linked = build(settings);
  }
  return linked;
};

/** Takes and gives "Name World". */
export const mainAlias = (alias: string) => current().get(alias) ?? alias;

/** If the alias or its main one has the text in it, in lower case. */
export const isNamed = (alias: string, text: string) =>
  alias.toLowerCase().includes(text) ||
  Boolean(current().get(alias)?.toLowerCase().includes(text));
