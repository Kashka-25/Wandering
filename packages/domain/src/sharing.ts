/** Live-location sharing durations (brief §9). Sharing is always off by default. */
export const SHARE_DURATIONS = [
  { id: '15m', label: '15 minutes', ms: 15 * 60_000 },
  { id: '1h', label: '1 hour', ms: 60 * 60_000 },
  { id: '8h', label: '8 hours', ms: 8 * 60 * 60_000 },
  { id: 'until_stopped', label: 'Until I stop', ms: null },
] as const;

export type ShareDurationId = (typeof SHARE_DURATIONS)[number]['id'];

export const AUDIENCE_KINDS = ['all_friends', 'groups', 'individuals'] as const;
export type AudienceKind = (typeof AUDIENCE_KINDS)[number];

export const LOCATION_PRECISIONS = ['precise', 'approximate'] as const;
export type LocationPrecision = (typeof LOCATION_PRECISIONS)[number];

/** Returns the session end time, or `null` for "until stopped". */
export function sharingExpiresAt(startedAt: Date, durationId: ShareDurationId): Date | null {
  const duration = SHARE_DURATIONS.find((d) => d.id === durationId);
  if (!duration) throw new Error(`Unknown share duration: ${String(durationId)}`);
  return duration.ms === null ? null : new Date(startedAt.getTime() + duration.ms);
}

/** Social Story lifetime: 24 h by default, up to 7 days (PRODUCT_SPEC ST-2, proposed maximum). */
export const STORY_LIFETIME = {
  defaultMs: 24 * 60 * 60_000,
  minMs: 60 * 60_000,
  maxMs: 7 * 24 * 60 * 60_000,
} as const;

export function storyExpiresAt(
  createdAt: Date,
  lifetimeMs: number = STORY_LIFETIME.defaultMs,
): Date {
  if (
    !Number.isFinite(lifetimeMs) ||
    lifetimeMs < STORY_LIFETIME.minMs ||
    lifetimeMs > STORY_LIFETIME.maxMs
  ) {
    throw new RangeError('A Story must last between 1 hour and 7 days.');
  }
  return new Date(createdAt.getTime() + lifetimeMs);
}
