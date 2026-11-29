import { render, screen, within } from '@testing-library/react-native';
import { CAPTURE_ACTIONS, actionsFor } from './captureActions';
import { CaptureSheet } from './CaptureSheet';

describe('capture actions', () => {
  it('splits every action into exactly one side of the privacy boundary', () => {
    const priv = actionsFor('private');
    const soc = actionsFor('social');
    expect(priv.length + soc.length).toBe(CAPTURE_ACTIONS.length);
    expect(priv.map((a) => a.id)).toEqual([
      'new-moment',
      'check-in',
      'save-place',
      'start-journey',
    ]);
    expect(soc.map((a) => a.id)).toEqual(['new-story', 'share-location']);
  });

  it('never offers a private action that shares anything', () => {
    for (const a of actionsFor('private')) {
      expect(`${a.title} ${a.description}`.toLowerCase()).not.toMatch(/share|friend|story/);
    }
  });
});

describe('<CaptureSheet />', () => {
  it('renders private and social actions in separate sections', async () => {
    await render(<CaptureSheet />);
    const priv = screen.getByTestId('capture-section-private');
    const soc = screen.getByTestId('capture-section-social');

    expect(within(priv).getByText('Write a Moment')).toBeTruthy();
    expect(within(priv).queryByText('Post a Story')).toBeNull();
    expect(within(soc).getByText('Post a Story')).toBeTruthy();
    expect(within(soc).queryByText('Write a Moment')).toBeNull();
  });

  it('marks unbuilt actions as unavailable instead of rendering dead buttons', async () => {
    await render(<CaptureSheet />);
    for (const a of CAPTURE_ACTIONS.filter((x) => !x.href)) {
      const row = screen.getByTestId(`capture-${a.id}`);
      expect(row.props.accessibilityState).toEqual({ disabled: true });
      expect(row.props.accessibilityLabel).toContain(`arrives in ${a.availableIn}`);
    }
    // Only built actions are buttons.
    expect(screen.getAllByRole('button').map((b) => b.props.testID)).toEqual(
      CAPTURE_ACTIONS.filter((x) => x.href).map((x) => `capture-${x.id}`),
    );
  });

  it('every action is either built (with a destination) or names its phase', () => {
    for (const a of CAPTURE_ACTIONS) expect(Boolean(a.href) !== Boolean(a.availableIn)).toBe(true);
  });
});
