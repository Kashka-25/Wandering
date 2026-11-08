/** Source of cryptographically secure random bytes (expo-crypto on device, node:crypto in tests). */
export type RandomBytes = (count: number) => Uint8Array;

/**
 * UUIDv7 (RFC 9562): a 48-bit Unix-millisecond timestamp, then random bits.
 * Ids are generated on the device, so records exist before the server knows
 * about them (ADR 0005). They sort roughly by creation time.
 */
export function uuidv7(randomBytes: RandomBytes, nowMs: number = Date.now()): string {
  const bytes = randomBytes(16);
  if (bytes.length !== 16) throw new Error('randomBytes must return 16 bytes');
  const ts = BigInt(Math.floor(nowMs));
  for (let i = 0; i < 6; i++) bytes[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70; // version 7
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // RFC variant
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
