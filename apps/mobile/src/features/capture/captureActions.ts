/**
 * Everything the Compass button can start, split by privacy boundary
 * (DESIGN_SYSTEM §8, PRODUCT_SPEC principles 3–5).
 *
 * `availableIn` names the roadmap phase that delivers the action. Until then
 * the action is shown as unavailable, never as a button that does nothing.
 */
export type CaptureAudience = 'private' | 'social';

export interface CaptureAction {
  id: string;
  audience: CaptureAudience;
  title: string;
  description: string;
  availableIn: 'Phase 2' | 'Phase 3' | 'Phase 4';
}

export const CAPTURE_ACTIONS: readonly CaptureAction[] = [
  {
    id: 'start-journey',
    audience: 'private',
    title: 'Start a journey',
    description: 'Record your route while you explore.',
    availableIn: 'Phase 3',
  },
  {
    id: 'check-in',
    audience: 'private',
    title: 'Check in here',
    description: 'Mark where you are in your atlas.',
    availableIn: 'Phase 2',
  },
  {
    id: 'new-moment',
    audience: 'private',
    title: 'New Moment',
    description: 'Write, photograph or record a memory.',
    availableIn: 'Phase 2',
  },
  {
    id: 'save-place',
    audience: 'private',
    title: 'Save a place',
    description: 'Add a destination to your wishlist.',
    availableIn: 'Phase 2',
  },
  {
    id: 'new-story',
    audience: 'social',
    title: 'New Story',
    description: 'Share something with friends you choose. It expires.',
    availableIn: 'Phase 4',
  },
  {
    id: 'share-location',
    audience: 'social',
    title: 'Share my location',
    description: 'Choose who sees where you are, and for how long.',
    availableIn: 'Phase 4',
  },
];

export const actionsFor = (audience: CaptureAudience) =>
  CAPTURE_ACTIONS.filter((a) => a.audience === audience);
