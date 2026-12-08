import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractKeys, SRC } from './i18n-keys.mjs';

const LANGUAGES = ['pt-BR', 'es-419', 'hi'];
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const catalog = (lang: string): Record<string, string> =>
  JSON.parse(fs.readFileSync(path.join(SRC, 'i18n', 'catalogs', `${lang}.json`), 'utf8'));

describe('translations', () => {
  const { keys } = extractKeys();
  const english = [...keys.keys()].filter((k) => k !== '');

  it('finds the app’s strings', () => {
    expect(english.length).toBeGreaterThan(900);
    expect(english).toContain('Sign in');
  });

  for (const lang of LANGUAGES) {
    describe(lang, () => {
      const c = catalog(lang);

      it('translates every string', () => {
        expect(english.filter((k) => !c[k]?.trim())).toEqual([]);
      });

      it('keeps no strings the app no longer uses', () => {
        expect(Object.keys(c).filter((k) => !keys.has(k))).toEqual([]);
      });

      it('keeps every {placeholder}', () => {
        const wrong = english.filter(
          (k) => c[k] && placeholders(c[k]).join() !== placeholders(k).join(),
        );
        expect(wrong).toEqual([]);
      });
    });
  }
});
