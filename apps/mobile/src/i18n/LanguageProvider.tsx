import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import {
  getLanguage,
  resolveLanguage,
  setLanguage,
  type Language,
  type LanguageChoice,
} from './index';
import { loadLanguageChoice, saveLanguageChoice } from './languageStore';

interface LanguageContextValue {
  language: Language;
  choice: LanguageChoice;
  choose(choice: LanguageChoice): void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

/**
 * Loads the saved language (or follows the device) before showing anything. The app shell keys its
 * screens by `language`, so every t() runs again when the choice changes; data providers above
 * that key stay mounted (an unsynced change on the web must not be dropped).
 */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<LanguageChoice | null>(null);

  useEffect(() => {
    let live = true;
    void loadLanguageChoice().then((c) => {
      if (live) setChoice(c);
    });
    return () => {
      live = false;
    };
  }, []);

  const language = choice ? resolveLanguage(choice) : null;
  if (language) setLanguage(language);

  useEffect(() => {
    if (language && Platform.OS === 'web')
      globalThis.document?.documentElement.setAttribute('lang', language);
  }, [language]);

  const choose = useCallback((next: LanguageChoice) => {
    setChoice(next);
    void saveLanguageChoice(next);
  }, []);

  const value = useMemo(
    () => (language && choice ? { language, choice, choose } : null),
    [language, choice, choose],
  );

  if (!value) return null;
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  // Outside the provider (screen tests): the current language, and choosing applies it directly.
  return (
    useContext(LanguageContext) ?? {
      language: getLanguage(),
      choice: 'system',
      choose: (c) => setLanguage(resolveLanguage(c)),
    }
  );
}
