import { describe, expect, it } from 'vitest';
import { STORY_LIFETIME, sharingExpiresAt, storyExpiresAt } from './sharing';

const start = new Date('2026-11-04T12:00:00Z');

describe('sharing durations', () => {
  it('computes fixed durations', () => {
    expect(sharingExpiresAt(start, '15m')?.toISOString()).toBe('2026-11-04T12:15:00.000Z');
    expect(sharingExpiresAt(start, '1h')?.toISOString()).toBe('2026-11-04T13:00:00.000Z');
    expect(sharingExpiresAt(start, '8h')?.toISOString()).toBe('2026-11-04T20:00:00.000Z');
  });

  it('returns null for until-stopped', () => {
    expect(sharingExpiresAt(start, 'until_stopped')).toBeNull();
  });
});

describe('story lifetime', () => {
  it('defaults to 24 hours', () => {
    expect(storyExpiresAt(start).toISOString()).toBe('2026-11-05T12:00:00.000Z');
  });

  it('rejects stories that would never expire or last too long', () => {
    expect(() => storyExpiresAt(start, Infinity)).toThrow(RangeError);
    expect(() => storyExpiresAt(start, STORY_LIFETIME.maxMs + 1)).toThrow(RangeError);
    expect(() => storyExpiresAt(start, 0)).toThrow(RangeError);
  });
});
