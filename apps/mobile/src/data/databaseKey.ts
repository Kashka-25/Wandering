import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/**
 * One random 256-bit key per user and device, held in the Android Keystore or
 * iOS Keychain. It never leaves the device and is never synced.
 *
 * AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: background journey recording (Phase 3)
 * must be able to write while the phone is locked, and the key is excluded
 * from backups and device transfers.
 */
const keyName = (userId: string) => `wandering.dbkey.${userId.replace(/[^a-zA-Z0-9]/g, '')}`;

const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function getOrCreateDatabaseKey(userId: string): Promise<string> {
  const existing = await SecureStore.getItemAsync(keyName(userId), options);
  if (existing && /^[0-9a-f]{64}$/.test(existing)) return existing;
  const key = toHex(await Crypto.getRandomBytesAsync(32));
  await SecureStore.setItemAsync(keyName(userId), key, options);
  return key;
}

/** Called when the user deletes their account or chooses "remove my data from this device". */
export async function forgetDatabaseKey(userId: string): Promise<void> {
  await SecureStore.deleteItemAsync(keyName(userId), options);
}
