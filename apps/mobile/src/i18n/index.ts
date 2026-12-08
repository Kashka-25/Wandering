import { CATALOGS } from './catalogs';

/**
 * App translations (ADR 0020). Strings are written in English in the code and wrapped in t():
 * the English text is the key, so a missing translation falls back to English rather than a blank.
 * Placeholders look like {name}; plural pairs go through tn().
 */
export const LANGUAGES = ['en', 'pt-BR', 'es-419', 'hi'] as const;
export type Language = (typeof LANGUAGES)[number];
/** 'system' follows the phone or browser language. */
export type LanguageChoice = Language | 'system';

/** Each language named in itself, so anyone can find their own. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  'pt-BR': 'Português (Brasil)',
  'es-419': 'Español (Latinoamérica)',
  hi: 'हिन्दी',
};

/** The locale given to Intl for dates and numbers. English keeps the device's own (en-GB, en-AU…). */
const INTL_LOCALE: Record<Language, string | undefined> = {
  en: undefined,
  'pt-BR': 'pt-BR',
  'es-419': 'es-419',
  hi: 'hi-IN',
};

let current: Language = 'en';

/** Picks a supported language from BCP 47 tags in preference order; English when none match. */
export function matchLanguage(tags: readonly (string | null | undefined)[]): Language {
  for (const raw of tags) {
    const tag = (raw ?? '').toLowerCase().replace('_', '-');
    if (tag.startsWith('pt')) return 'pt-BR';
    if (tag.startsWith('es')) return 'es-419';
    if (tag === 'hi' || tag.startsWith('hi-')) return 'hi';
    if (tag === 'en' || tag.startsWith('en-')) return 'en';
  }
  return 'en';
}

/** The phone's or browser's languages, most preferred first. No native module needed. */
export function deviceLanguageTags(): string[] {
  const nav = globalThis.navigator as
    { languages?: readonly string[]; language?: string } | undefined;
  const tags: string[] = [...(nav?.languages ?? []), ...(nav?.language ? [nav.language] : [])];
  try {
    tags.push(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    // No Intl: English.
  }
  return tags;
}

export const deviceLanguage = (): Language => matchLanguage(deviceLanguageTags());

export const resolveLanguage = (choice: LanguageChoice): Language =>
  choice === 'system' ? deviceLanguage() : choice;

export function setLanguage(language: Language): void {
  current = language;
}

export const getLanguage = (): Language => current;

/** For toLocaleDateString / toLocaleString: undefined keeps the device's own English. */
export const intlLocale = (): string | undefined => INTL_LOCALE[current];

type Vars = Record<string, string | number | null | undefined>;

function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const v = vars[name];
    return v === undefined || v === null ? whole : String(v);
  });
}

/** Translates English text into the current language, filling {placeholders}. */
export function t(english: string, vars?: Vars): string {
  const catalog = CATALOGS[current];
  return fill((catalog && catalog[english]) || english, vars);
}

/** CLDR "one" category for the supported languages. */
export function isOne(language: Language, count: number): boolean {
  const n = Math.abs(count);
  switch (language) {
    case 'pt-BR': // 0 and 1 (and 1.5) are singular in Portuguese.
      return Math.floor(n) === 0 || Math.floor(n) === 1;
    case 'hi':
      return Math.floor(n) === 0 || n === 1;
    default:
      return n === 1;
  }
}

/** A count with the right plural: tn(n, '{count} place', '{count} places'). */
export function tn(count: number, one: string, other: string, vars?: Vars): string {
  return t(isOne(current, count) ? one : other, { count, ...vars });
}

/** Marks text for translation where it is defined (module constants); translate it with t() where shown. */
export const tk = <T extends string>(english: T): T => english;

/**
 * A lookup table of English labels (written with tk()) that translates on every read, so a module
 * constant follows a change of language: translated({ walk: tk('On foot') }).walk → 'A pé'.
 */
export function translated<K extends string>(
  table: Record<K, string>,
): Readonly<Record<K, string>> {
  return new Proxy(table, {
    get: (target, key) =>
      typeof key === 'string' && Object.prototype.hasOwnProperty.call(target, key)
        ? t(target[key as K])
        : Reflect.get(target, key),
  });
}
