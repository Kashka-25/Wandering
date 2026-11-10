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
  title: string;
  description: string;
  availableIn?: 'Phase 2' | 'Phase 3' | 'Phase 4';
  /** Where the action leads, once built. */
  href?: '/atlas?add=1' | '/check-in' | '/moment/new' | '/journey/new' | '/story/new' | '/share';
}

export const CAPTURE_ACTIONS: readonly CaptureAction[] = [
  {
    id: 'start-journey',
    audience: 'private',
    title: 'Start a journey',
    description: 'Record your path while you explore. It stays private.',
    href: '/journey/new',
  },
  {
    id: 'check-in',
    audience: 'private',
    title: 'Check in here',
    description: 'Mark where you are in your atlas.',
    href: '/check-in',
  },
  {
    id: 'new-moment',
    audience: 'private',
    title: 'New Moment',
    description: 'Write down a memory, with photos if you like.',
    href: '/moment/new',
  },
  {
    id: 'save-place',
    audience: 'private',
    title: 'Save a place',
    description: 'Add a destination to your atlas.',
    href: '/atlas?add=1',
  },
  {
    id: 'new-story',
    audience: 'social',
    title: 'New Story',
    description: 'Share something with friends you choose. It expires.',
    href: '/story/new',
  },
  {
    id: 'share-location',
    audience: 'social',
    title: 'Share my location',
    description: 'Choose who sees where you are, and for how long.',
    href: '/share',
  },
];

export const actionsFor = (audience: CaptureAudience) =>
  CAPTURE_ACTIONS.filter((a) => a.audience === audience);
