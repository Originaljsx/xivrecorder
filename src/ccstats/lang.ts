/** The app's text is written in English and looked up in ja.ts. */
import { ACTIONS, STATUSES } from 'pvp-log';
import ja from './ja';

const KEY = 'ccstats.lang';

export const LANGS = { en: 'English', ja: '日本語' } as const;
export type Lang = keyof typeof LANGS;

const load = (): Lang => {
  const saved = localStorage.getItem(KEY);
  if (saved === 'en' || saved === 'ja') return saved;
  return navigator.language.startsWith('ja') ? 'ja' : 'en';
};

export const lang = load();

/** Starts the page again, as lists of text are made when it loads. */
export const setLang = (next: Lang) => {
  localStorage.setItem(KEY, next);
  window.location.reload();
};

type Names = Partial<Record<string, { en: string; ja: string }>>;

const gameNames = () => {
  const all: Names[] = [STATUSES, ACTIONS];
  return Object.fromEntries(
    all
      .flatMap((names) => Object.values(names))
      .flatMap((name) => (name ? [[name.en, name.ja]] : [])),
  );
};

const table: Partial<Record<string, string>> =
  lang === 'ja' ? { ...gameNames(), ...ja } : {};

/** `{0}`, `{1}`... are filled in. Text without a translation stays as it is. */
export const t = (text: string, ...values: (string | number)[]) =>
  (table[text] ?? text).replace(/\{(\d)\}/g, (_, i) =>
    String(values[Number(i)] ?? ''),
  );
