import { fireEvent, render, screen } from '@testing-library/react-native';
import { ActivityPill } from './ActivityPill';
import { EmptyState, ErrorState } from './StateViews';
import { MapLegend } from './MapLegend';
import { StatusBadge } from './StatusBadge';

describe('<MapLegend />', () => {
  it('starts collapsed and expands to show every status label', async () => {
    await render(<MapLegend />);
    expect(screen.queryByTestId('map-legend-items')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Show map legend' }));
    for (const label of ['Saved', 'Wishlist', 'Planned', 'In progress', 'Visited']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'Hide map legend' })).toBeTruthy();
  });
});

describe('<StatusBadge />', () => {
  it('announces the status in words, not colour alone', async () => {
    await render(<StatusBadge status="in_progress" />);
    expect(screen.getByLabelText('Status: In progress')).toBeTruthy();
  });
});

describe('<EmptyState />', () => {
  it('renders no button when there is no real action', async () => {
    await render(<EmptyState title="Nothing yet" message="Soon." />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('renders exactly one action when given one', async () => {
    const onPress = jest.fn();
    await render(
      <EmptyState title="Nothing yet" message="Soon." action={{ label: 'Go', onPress }} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Go' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('<ErrorState />', () => {
  it('offers retry', async () => {
    const onRetry = jest.fn();
    await render(<ErrorState message="Oops" onRetry={onRetry} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('<ActivityPill />', () => {
  it('labels recording and sharing differently', async () => {
    await render(
      <>
        <ActivityPill kind="recording" onPress={jest.fn()} />
        <ActivityPill kind="sharing" onPress={jest.fn()} />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Recording journey' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sharing location' })).toBeTruthy();
  });
});
