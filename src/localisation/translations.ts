import chineseSimplified from './chineseSimplified';
import english from './english';
import german from './german';
import korean from './korean';
import { trust } from '../utils/trust';

export type Phrase = keyof typeof english;
export type Translations = Record<Phrase, string>;

const TRANSLATIONS = {
  English: english,
  한국어: korean,
  German: german,
  简体中文: chineseSimplified,
};

export type Language = keyof typeof TRANSLATIONS;
export const languages = trust<Language[]>(Object.keys(TRANSLATIONS));

let translations: Translations = english;

export const setLanguage = (language: Language) => {
  translations = TRANSLATIONS[language];
};

export const t = (phrase: Phrase) => translations[phrase];
