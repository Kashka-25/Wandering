import { tk } from '@/i18n';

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
  /** Needs a phone's GPS: shown as "On your phone" on a laptop. iPhones use it in the web app. */
  phoneOnly?: boolean;
  /** Where the action leads, once built. */
  href?: '/atlas?add=1' | '/check-in' | '/moment/new' | '/journey/new' | '/story/new' | '/share';
}

/** Most-used first (Cassidy's feedback, 29 Nov 2026: make Capture simpler and friendlier). */
export const CAPTURE_ACTIONS: readonly CaptureAction[] = [
  {
    id: 'new-moment',
    audience: 'private',
    title: tk('Write a Moment'),
    description: tk('A memory, with photos if you like'),
    href: '/moment/new',
  },
  {
    id: 'check-in',
    audience: 'private',
    title: tk('Check in here'),
    description: tk('Mark where you are'),
    href: '/check-in',
  },
  {
    id: 'save-place',
    audience: 'private',
    title: tk('Save a place'),
    description: tk('Add it to your atlas'),
    href: '/atlas?add=1',
  },
  {
    id: 'start-journey',
    audience: 'private',
    title: tk('Record a journey'),
    description: tk('Trace your path as you go'),
    phoneOnly: true,
    href: '/journey/new',
  },
  {
    id: 'new-story',
    audience: 'social',
    title: tk('Post a Story'),
    description: tk('For the friends you choose. It fades after a while'),
    href: '/story/new',
  },
  {
    id: 'share-location',
    audience: 'social',
    title: tk('Share my location'),
    description: tk('You pick who, and for how long'),
    phoneOnly: true,
    href: '/share',
  },
];

export const actionsFor = (audience: CaptureAudience) =>
  CAPTURE_ACTIONS.filter((a) => a.audience === audience);
