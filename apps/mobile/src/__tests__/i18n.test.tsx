import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { isOne, matchLanguage, setLanguage, t, tk, tn, translated, type Language } from '@/i18n';
import { formatDistance } from '@/features/routes/routeCopy';
import { monthTitle, weekdayHeadings } from '@/ui/calendar';
import { createFakeSupabase, makeSession } from '@/testing/fakeSupabase';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));

let mockClient: ReturnType<typeof createFakeSupabase>;
jest.mock('@/lib/supabase', () => ({
  get supabase() {
    return mockClient;
  },
  supabaseConfigError: null,
}));

jest.mock('@/data/openLocalDatabase', () => {
  const { LocalDatabase, migrate } = jest.requireActual('@wandering/local-data');
  const { nodeDriver, testRandomBytes } = jest.requireActual(
    '@wandering/local-data/src/testing/nodeDriver',
  );
  return {
    LocalStorageUnavailableError: class extends Error {},
    LOCAL_DATA_IS_EPHEMERAL: false,
    randomBytes: testRandomBytes,
    openLocalDatabase: async () => {
      const db = new LocalDatabase(nodeDriver());
      await migrate(db);
      return db;
    },
    removeLocalData: jest.fn(async () => undefined),
  };
});

const using = (language: Language, run: () => void) => {
  setLanguage(language);
  try {
    run();
  } finally {
    setLanguage('en');
  }
};

describe('choosing a language from the device', () => {
  it('maps phone and browser languages to the ones Wandering speaks', () => {
    expect(matchLanguage(['pt-PT'])).toBe('pt-BR');
    expect(matchLanguage(['pt_BR'])).toBe('pt-BR');
    expect(matchLanguage(['es-MX'])).toBe('es-419');
    expect(matchLanguage(['es-ES'])).toBe('es-419');
    expect(matchLanguage(['hi-IN'])).toBe('hi');
    expect(matchLanguage(['en-AU'])).toBe('en');
  });

  it('takes the first supported language in preference order, else English', () => {
    expect(matchLanguage(['fr-FR', 'es-AR', 'en-GB'])).toBe('es-419');
    expect(matchLanguage(['de-DE', 'ja-JP'])).toBe('en');
    expect(matchLanguage([])).toBe('en');
  });
});

describe('t and tn', () => {
  it('translates, fills placeholders and falls back to English', () => {
    using('pt-BR', () => {
      expect(t('Sign in')).toBe('Entrar');
      expect(t('Add {name}', { name: 'Lisboa' })).toBe('Adicionar Lisboa');
      expect(t('A string nobody translated')).toBe('A string nobody translated');
    });
    expect(t('Sign in')).toBe('Sign in');
  });

  it('uses each language’s plural rules', () => {
    // Portuguese treats 0 as singular; English and Spanish don’t; Hindi treats 0 and 1 as one.
    expect([isOne('pt-BR', 0), isOne('es-419', 0), isOne('en', 0), isOne('hi', 0)]).toEqual([
      true,
      false,
      false,
      true,
    ]);
    using('es-419', () => {
      expect(tn(1, '{count} friend', '{count} friends')).toBe('1 amigo');
      expect(tn(3, '{count} friend', '{count} friends')).toBe('3 amigos');
    });
  });

  it('translates lookup tables on every read', () => {
    const table = translated({ walk: tk('On foot') });
    expect(table.walk).toBe('On foot');
    using('hi', () => expect(table.walk).toBe('पैदल'));
  });
});

describe('dates and numbers follow the language', () => {
  it('names months and weekdays', () => {
    expect(monthTitle(2027, 5)).toBe('May 2027');
    using('pt-BR', () => {
      expect(monthTitle(2027, 5).toLowerCase()).toContain('maio');
      expect(weekdayHeadings()[0]?.toLowerCase()).toContain('seg');
    });
  });

  it('writes decimal commas where the language does', () => {
    expect(formatDistance(12_400)).toBe('12.4 km');
    using('es-419', () => expect(formatDistance(12_400)).toMatch(/^12[.,]4 km$/));
    using('pt-BR', () => expect(formatDistance(12_400)).toBe('12,4 km'));
  });
});

describe('the Language picker in Profile', () => {
  beforeEach(() => {
    mockStore.clear();
    setLanguage('en');
    mockClient = createFakeSupabase(makeSession());
  });
  afterEach(() => setLanguage('en'));

  it('switches the app to Português and remembers it', async () => {
    await renderRouter('./src/app', { initialUrl: '/profile' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Language' }));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Português (Brasil)' }));
    expect(await screen.findByText('Perfil')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Este dispositivo' }));
    expect(screen.getByRole('button', { name: 'Sair' })).toBeTruthy();
    expect(mockStore.get('wandering.language')).toBe('pt-BR');
  });

  it('opens in the saved language, and “Phone language” forgets the choice', async () => {
    mockStore.set('wandering.language', 'hi');
    await renderRouter('./src/app', { initialUrl: '/profile' });
    expect(await screen.findByText('प्रोफ़ाइल')).toBeTruthy();
    await fireEvent.press(await screen.findByRole('button', { name: t('Language') }));
    await fireEvent.press(await screen.findByRole('radio', { name: /^फ़ोन की भाषा/ }));
    expect(await screen.findByText('Profile')).toBeTruthy();
    expect(mockStore.has('wandering.language')).toBe(false);
  });
});
