/**
 * Destination lifecycle (ADR 0010).
 *
 *   WISHLIST → PLANNED → IN PROGRESS → VISITED
 *
 * - Moving forward may skip steps. For example, wishlist → visited means
 *   "I've already been there".
 * - Moving backward is allowed for real-life changes of plan:
 *   - planned → wishlist: plan dropped
 *   - in_progress → planned: trip postponed
 * - visited → planned / in_progress starts a revisit. Earlier visits and
 *   memories are kept in `destination_visits`, never erased.
 * - Any status can become `saved` (a place of interest with no travel intent).
 *
 * This table is the single source of truth. The Phase 2 SQL trigger mirrors it,
 * and a test will compare the two.
 */
export const DESTINATION_STATUSES = [
  'saved',
  'wishlist',
  'planned',
  'in_progress',
  'visited',
] as const;

export type DestinationStatus = (typeof DESTINATION_STATUSES)[number];

const TRANSITIONS: Readonly<Record<DestinationStatus, readonly DestinationStatus[]>> = {
  saved: ['wishlist', 'planned', 'in_progress', 'visited'],
  wishlist: ['planned', 'in_progress', 'visited', 'saved'],
  planned: ['in_progress', 'visited', 'wishlist', 'saved'],
  in_progress: ['visited', 'planned', 'saved'],
  visited: ['planned', 'in_progress', 'saved'],
};

export function isDestinationStatus(value: unknown): value is DestinationStatus {
  return typeof value === 'string' && (DESTINATION_STATUSES as readonly string[]).includes(value);
}

export function allowedNextStatuses(from: DestinationStatus): readonly DestinationStatus[] {
  return TRANSITIONS[from];
}

export function canTransition(from: DestinationStatus, to: DestinationStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** True when the transition starts a new trip to a place already visited. */
export function isRevisit(from: DestinationStatus, to: DestinationStatus): boolean {
  return from === 'visited' && (to === 'planned' || to === 'in_progress');
}

export class InvalidStatusTransitionError extends Error {
  constructor(
    readonly from: DestinationStatus,
    readonly to: DestinationStatus,
  ) {
    super(`Cannot move a destination from "${from}" to "${to}".`);
    this.name = 'InvalidStatusTransitionError';
  }
}

export function assertTransition(from: DestinationStatus, to: DestinationStatus): void {
  if (!canTransition(from, to)) throw new InvalidStatusTransitionError(from, to);
}
