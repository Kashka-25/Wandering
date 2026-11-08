import { CHUNK_SIZE, secureSessionStorage, safeKey } from '@/lib/secureSessionStorage';
import { friendlyAuthError, handleError, normalizeHandle, validateSignUp } from './validation';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => {
    if (!/^[a-zA-Z0-9._-]+$/.test(k)) throw new Error(`invalid key ${k}`);
    mockStore.set(k, v);
  },
  deleteItemAsync: async (k: string) => {
    mockStore.delete(k);
  },
}));

describe('secure session storage', () => {
  beforeEach(() => mockStore.clear());

  it('stores large sessions in chunks and reads them back', async () => {
    const big = 'x'.repeat(CHUNK_SIZE * 2 + 17);
    await secureSessionStorage.setItem('sb-127-auth-token', big);
    expect(mockStore.get('sb-127-auth-token.n')).toBe('3');
    expect(await secureSessionStorage.getItem('sb-127-auth-token')).toBe(big);
  });

  it('removes leftover chunks when a session shrinks, and on sign-out', async () => {
    await secureSessionStorage.setItem('k', 'y'.repeat(CHUNK_SIZE * 3));
    await secureSessionStorage.setItem('k', 'short');
    expect([...mockStore.keys()].sort()).toEqual(['k.0', 'k.n']);
    await secureSessionStorage.removeItem('k');
    expect(mockStore.size).toBe(0);
  });

  it('treats an incomplete write as no session', async () => {
    await secureSessionStorage.setItem('k', 'z'.repeat(CHUNK_SIZE + 1));
    mockStore.delete('k.1');
    expect(await secureSessionStorage.getItem('k')).toBeNull();
  });

  it('makes keys SecureStore-safe', () => {
    expect(safeKey('sb-http://x:1-auth')).toBe('sb-http___x_1-auth');
  });
});

describe('validation', () => {
  it('normalises handles', () => {
    expect(normalizeHandle(' @Amelia_E ')).toBe('amelia_e');
    expect(handleError('ab')).toMatch(/3–30/);
    expect(handleError('')).toBeUndefined();
  });

  it('validates sign-up', () => {
    expect(
      validateSignUp({
        displayName: '',
        handle: 'x!',
        email: 'nope',
        password: 'short',
        confirmPassword: '',
      }),
    ).toEqual({
      displayName: expect.any(String),
      handle: expect.any(String),
      email: 'Enter a valid email address.',
      password: 'Use at least 10 characters.',
    });
    expect(
      validateSignUp({
        displayName: 'A',
        handle: '',
        email: 'a@b.co',
        password: '0123456789',
        confirmPassword: 'x',
      }),
    ).toEqual({ confirmPassword: 'The passwords don’t match.' });
  });

  it('never reveals whether an account exists', () => {
    expect(
      friendlyAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' }),
    ).toBe('That email and password don’t match an account.');
    expect(friendlyAuthError({ status: 429, message: 'Too many' })).toMatch(/Too many attempts/);
    expect(friendlyAuthError({ message: 'Database error: secret detail' })).toBe(
      'Something went wrong. Please try again.',
    );
  });
});
