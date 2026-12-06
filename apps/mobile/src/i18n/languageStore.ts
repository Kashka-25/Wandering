import * as SecureStore from 'expo-secure-store';
import { LANGUAGES, type LanguageChoice } from './index';

/** The language picked in Profile. Not personal data: just a language code, kept on this phone. */
const KEY = 'wandering.language';

const valid = (v: string | null): v is LanguageChoice =>
  v === 'system' || (LANGUAGES as readonly string[]).includes(v ?? '');

export async function loadLanguageChoice(): Promise<LanguageChoice> {
  try {
    const v = await SecureStore.getItemAsync(KEY);
    return valid(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

export async function saveLanguageChoice(choice: LanguageChoice): Promise<void> {
  try {
    if (choice === 'system') await SecureStore.deleteItemAsync(KEY);
    else await SecureStore.setItemAsync(KEY, choice);
  } catch {
    // Not saved: the app follows the phone's language next time.
  }
}
