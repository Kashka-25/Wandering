/**
 * How a friend's shared location is presented (ADR 0007).
 *
 * The rule: never show an old location as current.
 *
 * - `live`        updated within the last 2 minutes
 * - `recent`      2–15 minutes old. Shown with "last seen N min ago" and a dashed ring.
 * - `stale`       older than 15 minutes, or a timestamp we cannot trust. Shown as unavailable.
 * - `unavailable` no location, or the sharing session has ended or expired
 */
export const FRESHNESS_THRESHOLDS = {
  liveMaxAgeMs: 2 * 60_000,
  recentMaxAgeMs: 15 * 60_000,
  /** Device clocks drift. A timestamp further than this into the future is not trusted. */
  futureSkewToleranceMs: 60_000,
} as const;

export type LocationFreshness = 'live' | 'recent' | 'stale' | 'unavailable';

export interface SharedLocationTiming {
  /** When the position fix was recorded. `null` if no position is shared. */
  recordedAt: Date | null;
  /** End of the sharing session. `null` means "until stopped". */
  sessionExpiresAt: Date | null;
  /** True once the owner has stopped sharing. */
  sessionStopped: boolean;
}

export function locationFreshness(
  timing: SharedLocationTiming,
  now: Date,
  thresholds = FRESHNESS_THRESHOLDS,
): LocationFreshness {
  if (timing.sessionStopped) return 'unavailable';
  if (timing.sessionExpiresAt && timing.sessionExpiresAt.getTime() <= now.getTime()) {
    return 'unavailable';
  }
  if (!timing.recordedAt) return 'unavailable';

  const ageMs = now.getTime() - timing.recordedAt.getTime();
  if (ageMs < -thresholds.futureSkewToleranceMs) return 'stale';
  if (ageMs <= thresholds.liveMaxAgeMs) return 'live';
  if (ageMs <= thresholds.recentMaxAgeMs) return 'recent';
  return 'stale';
}

/** Short human label for a freshness state. Never includes coordinates. */
export function freshnessLabel(
  freshness: LocationFreshness,
  recordedAt: Date | null,
  now: Date,
): string {
  switch (freshness) {
    case 'live':
      return 'Live';
    case 'recent': {
      const minutes = Math.max(
        1,
        Math.round((now.getTime() - (recordedAt?.getTime() ?? 0)) / 60_000),
      );
      return `Last seen ${minutes} min ago`;
    }
    case 'stale':
    case 'unavailable':
      return 'Location unavailable';
  }
}
