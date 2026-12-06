import { LANGUAGES, type LanguageChoice } from './index';

/**
 * The language picked in Profile, in localStorage. It is only a language code (not personal data)
 * and stays after sign-out, like the browser's own language setting.
 */
const KEY = 'wandering.language';

const valid = (v: string | null): v is LanguageChoice =>
  v === 'system' || (LANGUAGES as readonly string[]).includes(v ?? '');

export async function loadLanguageChoice(): Promise<LanguageChoice> {
  try {
    const v = globalThis.localStorage?.getItem(KEY) ?? null;
    return valid(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

export async function saveLanguageChoice(choice: LanguageChoice): Promise<void> {
  try {
    if (choice === 'system') globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, choice);
  } catch {
    // Private browsing can refuse storage: the app follows the browser's language next time.
  }
}
