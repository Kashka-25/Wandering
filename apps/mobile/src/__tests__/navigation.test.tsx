import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

const tab = (name: string) => screen.getByLabelText(new RegExp(`^${name}, tab`));

describe('app navigation', () => {
  it('opens on the Atlas and reaches every destination', async () => {
    await renderRouter('./src/app', { initialUrl: '/' });
    expect(await screen.findByText('Your atlas is waiting')).toBeTruthy();
    expect(screen).toHavePathname('/atlas');
    // Exactly one tab bar: the redirect must not stack a second copy of the tabs.
    expect(screen.getAllByLabelText(/^Atlas, tab/)).toHaveLength(1);

    await fireEvent.press(tab('Social'));
    expect(await screen.findByText('Your location is not shared')).toBeTruthy();

    await fireEvent.press(tab('Plan'));
    expect(await screen.findByText('No expeditions yet')).toBeTruthy();

    await fireEvent.press(tab('Journal'));
    expect(await screen.findByText('Your journal is empty')).toBeTruthy();
  });

  it('the Compass opens the capture sheet with the privacy split, and Close returns', async () => {
    await renderRouter('./src/app', { initialUrl: '/atlas' });
    await fireEvent.press(await screen.findByTestId('compass-button'));
    expect(await screen.findByText('Private')).toBeTruthy();
    expect(screen.getByText('Share with friends')).toBeTruthy();
    expect(screen).toHavePathname('/capture');

    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(screen).toHavePathname('/atlas');
  });

  it('a deep link straight to /capture can still be closed', async () => {
    await renderRouter('./src/app', { initialUrl: '/capture' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Close' }));
    expect(screen).toHavePathname('/atlas');
  });

  it('unknown routes show the not-found screen with a way back', async () => {
    await renderRouter('./src/app', { initialUrl: '/nowhere' });
    expect(await screen.findByText('This page doesn’t exist')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Back to your atlas' }));
    expect(screen).toHavePathname('/atlas');
  });
});
