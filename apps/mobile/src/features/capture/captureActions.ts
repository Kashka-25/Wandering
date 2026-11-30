/**
 * Everything the Compass button can start, split by privacy boundary
 * (DESIGN_SYSTEM §8, PRODUCT_SPEC principles 3–5).
 *
 * An action with `href` works now and opens that screen. One with `availableIn` names
 * the roadmap phase that delivers it, and is shown as unavailable until then, never as
 * a button that does nothing.
 */
export type CaptureAudience = 'private' | 'social';

export interface CaptureAction {
  id: string;
  audience: CaptureAudience;
  /** A short verb phrase: the tile's heading. */
  title: string;
  /** A few words under the title. */
  description: string;
  availableIn?: 'Phase 2' | 'Phase 3' | 'Phase 4';
  /** Needs the phone's GPS: shown as "On your phone" in the laptop (web) version. */
  phoneOnly?: boolean;
  /** Where the action leads, once built. */
  href?: '/atlas?add=1' | '/check-in' | '/moment/new' | '/journey/new' | '/story/new' | '/share';
}

/** Most-used first (Cassidy's feedback, 29 Nov 2026: make Capture simpler and friendlier). */
export const CAPTURE_ACTIONS: readonly CaptureAction[] = [
  {
    id: 'new-moment',
    audience: 'private',
    title: 'Write a Moment',
    description: 'A memory, with photos if you like',
    href: '/moment/new',
  },
  {
    id: 'check-in',
    audience: 'private',
    title: 'Check in here',
    description: 'Mark where you are',
    href: '/check-in',
  },
  {
    id: 'save-place',
    audience: 'private',
    title: 'Save a place',
    description: 'Add it to your atlas',
    href: '/atlas?add=1',
  },
  {
    id: 'start-journey',
    audience: 'private',
    title: 'Record a journey',
    description: 'Trace your path as you go',
    phoneOnly: true,
    href: '/journey/new',
  },
  {
    id: 'new-story',
    audience: 'social',
    title: 'Post a Story',
    description: 'For the friends you choose. It fades after a while',
    href: '/story/new',
  },
  {
    id: 'share-location',
    audience: 'social',
    title: 'Share my location',
    description: 'You pick who, and for how long',
    phoneOnly: true,
    href: '/share',
  },
];

export const actionsFor = (audience: CaptureAudience) =>
  CAPTURE_ACTIONS.filter((a) => a.audience === audience);
