import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasTranslation, resolveLang, setLang, t, translate } from '../src/shared/i18n/core';
import { GENERATORS } from '../src/shared/generators';
import { MOCK_PRESETS } from '../src/shared/mocksDefaults';
import { STEP_LABEL } from '../src/shared/testModel';

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : [];
  });

/** Every literal passed to t('…') in the sources, plus the label tables that are translated at render time. */
function collectKeys(): Map<string, string> {
  const keys = new Map<string, string>();
  const call = /\bt\(\s*(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)")/g;
  for (const file of walk(join(__dirname, '../src'))) {
    if (/[\\/]i18n[\\/](ru|uk)\.ts$/.test(file)) continue;
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(call)) {
      const raw = m[1] ?? m[2];
      // Unescape the way JavaScript would.
      const text = raw.replace(/\\(.)/g, (_w, c: string) => (c === 'n' ? '\n' : c));
      keys.set(text, file);
    }
  }
  for (const g of Object.values(GENERATORS)) keys.set(g.doc, 'generators.ts');
  for (const p of MOCK_PRESETS) keys.set(p.label, 'mocksDefaults.ts');
  for (const l of Object.values(STEP_LABEL)) keys.set(l, 'testModel.ts');
  return keys;
}

const placeholders = (s: string) => [...s.matchAll(/(?<!\{)\{(\w+)\}(?!\})/g)].map((m) => m[1]).sort().join(',');
/** Strings that are the same in every language (numbers, HTTP statuses, symbols). */
const sameEverywhere = (s: string) => !/[a-z]{3,}/i.test(s.replace(/\{\w+\}/g, '')) || /^\d{3} [A-Z]/.test(s);

describe('i18n', () => {
  const keys = collectKeys();

  it('finds the strings used in the sources', () => {
    expect(keys.size).toBeGreaterThan(400);
  });

  for (const lang of ['ru', 'uk'] as const) {
    it(`${lang}: every UI string has a translation`, () => {
      const missing = [...keys].filter(([k]) => !hasTranslation(lang, k) && !sameEverywhere(k)).map(([k, f]) => `${f}: ${k}`);
      expect(missing).toEqual([]);
    });

    it(`${lang}: translations keep the placeholders`, () => {
      const broken = [...keys.keys()].filter((k) => hasTranslation(lang, k) && placeholders(k) !== placeholders(translate(lang, k)));
      expect(broken).toEqual([]);
    });
  }

  it('substitutes parameters and falls back to English', () => {
    setLang('en');
    expect(t('Rules: {n}', { n: 3 })).toBe('Rules: 3');
    expect(t('A string nobody translated {x}', { x: 1 })).toBe('A string nobody translated 1');
    setLang('ru');
    expect(t('Rules: {n}', { n: 3 })).toBe('Правил: 3');
    setLang('uk');
    expect(t('Save')).toBe('Зберегти');
    setLang('en');
  });

  it('resolves the language from the setting and the browser', () => {
    expect(resolveLang('auto', 'ru-RU')).toBe('ru');
    expect(resolveLang('auto', 'uk')).toBe('uk');
    expect(resolveLang('auto', 'be-BY')).toBe('ru');
    expect(resolveLang('auto', 'de')).toBe('en');
    expect(resolveLang(undefined, undefined)).toBe('en');
    expect(resolveLang('uk', 'en-US')).toBe('uk');
  });
});
