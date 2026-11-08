import { render, screen } from '@testing-library/react-native';
import { SyncBadge, describeSync } from './SyncBadge';

const base = { pending: 0, conflicts: 0, lastSyncedAt: null, lastError: null };

describe('describeSync', () => {
  it('reassures when offline: nothing is lost', () => {
    expect(describeSync({ ...base, pending: 3 }, true)).toEqual({
      label: 'Offline · 3 changes saved on this device',
      tone: 'waiting',
    });
    expect(describeSync(base, true).label).toBe('Offline · everything is saved on this device');
  });

  it('counts waiting changes when online', () => {
    expect(describeSync({ ...base, pending: 1 }, false).label).toBe('1 change waiting to sync');
  });

  it('puts conflicts first, because they need the user', () => {
    expect(describeSync({ ...base, pending: 2, conflicts: 1 }, false)).toEqual({
      label: '1 change needs your review',
      tone: 'attention',
    });
  });

  it('distinguishes "synced" from "never synced"', () => {
    expect(describeSync({ ...base, lastSyncedAt: '2026-11-04T12:00:00Z' }, false).label).toBe(
      'All changes synced',
    );
    expect(describeSync(base, false).label).toBe('Saved on this device');
  });
});

describe('<SyncBadge />', () => {
  it('announces the status to screen readers', async () => {
    await render(<SyncBadge status={{ ...base, pending: 2 }} offline={false} />);
    expect(screen.getByLabelText('Sync status: 2 changes waiting to sync')).toBeTruthy();
  });
});
