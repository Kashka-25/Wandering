import { describe, expect, it } from 'vitest';
import { freshnessLabel, locationFreshness } from './locationFreshness';

const now = new Date('2026-11-04T12:00:00Z');
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
const active = { sessionExpiresAt: null, sessionStopped: false };

describe('location freshness', () => {
  it('is live up to 2 minutes', () => {
    expect(locationFreshness({ ...active, recordedAt: minutesAgo(0) }, now)).toBe('live');
    expect(locationFreshness({ ...active, recordedAt: minutesAgo(2) }, now)).toBe('live');
  });

  it('is recent between 2 and 15 minutes, with an honest label', () => {
    const recordedAt = minutesAgo(7);
    const f = locationFreshness({ ...active, recordedAt }, now);
    expect(f).toBe('recent');
    expect(freshnessLabel(f, recordedAt, now)).toBe('Last seen 7 min ago');
  });

  it('never presents an old location as current', () => {
    const f = locationFreshness({ ...active, recordedAt: minutesAgo(16) }, now);
    expect(f).toBe('stale');
    expect(freshnessLabel(f, minutesAgo(16), now)).toBe('Location unavailable');
  });

  it('is unavailable once the session has expired, even with a fresh fix', () => {
    expect(
      locationFreshness(
        { recordedAt: minutesAgo(0), sessionExpiresAt: minutesAgo(1), sessionStopped: false },
        now,
      ),
    ).toBe('unavailable');
  });

  it('is unavailable once sharing has stopped', () => {
    expect(
      locationFreshness(
        { recordedAt: minutesAgo(0), sessionExpiresAt: null, sessionStopped: true },
        now,
      ),
    ).toBe('unavailable');
  });

  it('is unavailable with no position', () => {
    expect(locationFreshness({ ...active, recordedAt: null }, now)).toBe('unavailable');
  });

  it('distrusts timestamps far in the future', () => {
    expect(locationFreshness({ ...active, recordedAt: minutesAgo(-5) }, now)).toBe('stale');
    expect(locationFreshness({ ...active, recordedAt: minutesAgo(-0.5) }, now)).toBe('live');
  });
});
