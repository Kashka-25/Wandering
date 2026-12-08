import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Session storage for supabase-js, kept in the Android Keystore or iOS Keychain.
 *
 * Supabase sessions (access + refresh token) are larger than some iOS
 * versions accept in one SecureStore entry (~2 KB), so values are split into
 * chunks. Nothing goes to plain AsyncStorage.
 */
export const CHUNK_SIZE = 1800;

const options: SecureStore.SecureStoreOptions = {
  // The refresh token must be readable for background sync after the first unlock, never synced off-device.
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/** SecureStore keys may contain only letters, digits, ".", "-" and "_". */
export const safeKey = (key: string) => key.replace(/[^a-zA-Z0-9._-]/g, '_');

export interface AsyncKeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const secureSessionStorage: AsyncKeyValueStore = {
  async getItem(key) {
    const k = safeKey(key);
    const count = Number(await SecureStore.getItemAsync(`${k}.n`, options));
    if (!Number.isInteger(count) || count <= 0) return null;
    const parts: string[] = [];
    for (let i = 0; i < count; i++) {
      const part = await SecureStore.getItemAsync(`${k}.${i}`, options);
      if (part === null) return null; // incomplete write: treat as signed out rather than use a corrupt session
      parts.push(part);
    }
    return parts.join('');
  },

  async setItem(key, value) {
    const k = safeKey(key);
    const previous = Number(await SecureStore.getItemAsync(`${k}.n`, options)) || 0;
    const count = Math.max(1, Math.ceil(value.length / CHUNK_SIZE));
    for (let i = 0; i < count; i++) {
      await SecureStore.setItemAsync(
        `${k}.${i}`,
        value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
        options,
      );
    }
    await SecureStore.setItemAsync(`${k}.n`, String(count), options);
    for (let i = count; i < previous; i++) await SecureStore.deleteItemAsync(`${k}.${i}`, options);
  },

  async removeItem(key) {
    const k = safeKey(key);
    const count = Number(await SecureStore.getItemAsync(`${k}.n`, options)) || 0;
    await SecureStore.deleteItemAsync(`${k}.n`, options);
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${k}.${i}`, options);
  },
};

/**
 * Web build only (SecureStore does not exist in browsers): the sign-in session sits in the site's
 * localStorage so a tester stays signed in, as any website does. No travel data is stored there
 * (ADR 0019); signing out removes the session.
 */
const webStorage: AsyncKeyValueStore = {
  async getItem(key) {
    return globalThis.localStorage?.getItem(key) ?? null;
  },
  async setItem(key, value) {
    globalThis.localStorage?.setItem(key, value);
  },
  async removeItem(key) {
    globalThis.localStorage?.removeItem(key);
  },
};

export const sessionStorage: AsyncKeyValueStore =
  Platform.OS === 'web' ? webStorage : secureSessionStorage;
