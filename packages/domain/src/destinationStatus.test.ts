import { describe, expect, it } from 'vitest';
import {
  DESTINATION_STATUSES,
  InvalidStatusTransitionError,
  allowedNextStatuses,
  assertTransition,
  canTransition,
  isDestinationStatus,
  isRevisit,
} from './destinationStatus';

describe('destination lifecycle', () => {
  it('supports the brief’s main path WISHLIST → PLANNED → IN PROGRESS → VISITED', () => {
    expect(canTransition('wishlist', 'planned')).toBe(true);
    expect(canTransition('planned', 'in_progress')).toBe(true);
    expect(canTransition('in_progress', 'visited')).toBe(true);
  });

  it('allows a revisit without losing the visited history', () => {
    expect(canTransition('visited', 'planned')).toBe(true);
    expect(isRevisit('visited', 'planned')).toBe(true);
    expect(isRevisit('wishlist', 'planned')).toBe(false);
  });

  it('never allows a no-op transition', () => {
    for (const s of DESTINATION_STATUSES) expect(canTransition(s, s)).toBe(false);
  });

  it('does not let an in-progress trip jump back to the wishlist', () => {
    expect(canTransition('in_progress', 'wishlist')).toBe(false);
    expect(() => assertTransition('in_progress', 'wishlist')).toThrow(InvalidStatusTransitionError);
  });

  it('lets every status become a saved place', () => {
    for (const s of DESTINATION_STATUSES.filter((x) => x !== 'saved')) {
      expect(allowedNextStatuses(s)).toContain('saved');
    }
  });

  it('only lists real statuses as targets', () => {
    for (const s of DESTINATION_STATUSES) {
      for (const t of allowedNextStatuses(s)) expect(isDestinationStatus(t)).toBe(true);
    }
    expect(isDestinationStatus('public')).toBe(false);
  });
});
