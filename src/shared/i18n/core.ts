import { ru } from './ru';
import { uk } from './uk';

/**
 * Tiny gettext-style i18n: the English text is the key, so the code reads as plain English
 * and English needs no dictionary. Other languages map "English text" -> "translation".
 * This file is pure (no browser APIs) so that shared logic and unit tests can use it.
 */
export type Lang = 'en' | 'ru' | 'uk';
export type LangSetting = 'auto' | Lang;

export const LANGS: Array<{ id: Lang; name: string }> = [
  { id: 'en', name: 'English' },
  { id: 'ru', name: 'Русский' },
  { id: 'uk', name: 'Українська' },
];

const DICTS: Record<Exclude<Lang, 'en'>, Record<string, string>> = { ru, uk };

let current: Lang = 'en';

export const getLang = (): Lang => current;
export function setLang(lang: Lang): void {
  current = lang;
}

/** "auto" follows the browser UI language; anything we have no dictionary for falls back to English. */
export function resolveLang(setting: LangSetting | undefined, uiLanguage: string | undefined): Lang {
  if (setting && setting !== 'auto') return setting;
  const code = (uiLanguage ?? '').toLowerCase().split(/[-_]/)[0];
  if (code === 'ru' || code === 'be') return 'ru';
  if (code === 'uk') return 'uk';
  return 'en';
}

export type Params = Record<string, string | number>;

const fill = (text: string, params?: Params) =>
  params ? text.replace(/(?<!\{)\{(\w+)\}(?!\})/g, (m, k: string) => (k in params ? String(params[k]) : m)) : text;

/** Translates an English UI string; `{name}` placeholders are replaced from `params` (`{{name}}` is left alone: that is template syntax shown to the user). */
export function t(text: string, params?: Params): string {
  const dict = current === 'en' ? undefined : DICTS[current];
  return fill(dict?.[text] ?? text, params);
}

/** Translation for a specific language (used by tests and the dictionary completeness check). */
export function translate(lang: Lang, text: string, params?: Params): string {
  return fill((lang === 'en' ? undefined : DICTS[lang])?.[text] ?? text, params);
}

export const hasTranslation = (lang: Exclude<Lang, 'en'>, text: string): boolean => text in DICTS[lang];
