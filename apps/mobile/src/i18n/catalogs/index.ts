import type { Language } from '../index';
import es419 from './es-419.json';
import hi from './hi.json';
import ptBR from './pt-BR.json';

/**
 * English text → translation. Built from the code by `node scripts/i18n-keys.mjs`; scripts/i18n.test.ts
 * fails when a catalog misses a string, keeps one the app no longer uses, or changes a {placeholder}.
 */
export type Catalog = Readonly<Record<string, string>>;

export const CATALOGS: Partial<Record<Language, Catalog>> = {
  'pt-BR': ptBR,
  'es-419': es419,
  hi,
};
