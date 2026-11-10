import type { Destination, Visit } from '@wandering/local-data';
import { dateRange } from '@/features/expeditions/expeditionCopy';
import { buildTimeline } from '@/features/journal/timeline';

const place = (id: string, extra: Partial<Destination> = {}) =>
  ({
    id,
    name: id,
    status: 'visited',
    estStart: null,
    estEnd: null,
    notes: null,
    ...extra,
  }) as Destination;
const visit = (id: string, destinationId: string, arrivedAt: string) =>
  ({ id, destinationId, arrivedAt }) as Visit;

describe('the Journal timeline', () => {
  it('leaves out check-ins at places you removed', () => {
    const kept = place('Terra Sangha', { estStart: '2026-11-03', estEnd: '2026-11-09' });
    const days = buildTimeline(
      [],
      [
        visit('v1', 'Terra Sangha', '2026-11-03T09:00:00Z'),
        visit('v2', 'Old cafe', '2026-11-04T09:00:00Z'), // its place was removed
      ],
      [kept],
    );
    const entries = days.flatMap((d) => d.entries);
    expect(entries.map((e) => e.id)).toEqual(['v1']);
    expect(entries[0]).toMatchObject({ kind: 'visit', place: kept });
  });

  it('describes a stay with its dates', () => {
    expect(dateRange({ startDate: '2026-11-03', endDate: '2026-11-09' })).toMatch(/3.*–.*9/);
    expect(dateRange({ startDate: '2026-11-03', endDate: null })).toMatch(/^From /);
    expect(dateRange({ startDate: null, endDate: null })).toBeNull();
  });
});
