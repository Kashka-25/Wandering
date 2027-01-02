import type { Route } from '@wandering/local-data';
import { plannedRoutesAt } from '@/features/map/atlasLines';
import { routeFeatures, routeLayers } from '@/features/map/routeLines';

const route = (id: string, waypoints: Route['waypoints'], expeditionId: string | null = null) =>
  ({ id, expeditionId, name: id, travelMode: 'flight', waypoints }) as Route;

const lisbon = { id: 'lisbon', location: { lat: 38.7223, lng: -9.1393 } };
const routes = [
  route('kyoto', [
    { lat: 38.7223, lng: -9.1393, destinationId: 'lisbon' },
    { lat: 35.0116, lng: 135.7681, destinationId: 'kyoto' },
  ]),
  // Spots picked on the map near Lisbon, not linked to the place.
  route('alfama', [
    { lat: 38.7101, lng: -9.1366 },
    { lat: 38.7118, lng: -9.1301 },
  ]),
  route('garden', [
    { lat: -33.9249, lng: 18.4241, destinationId: 'cape-town' },
    { lat: -34.4187, lng: 19.2345, destinationId: 'hermanus' },
  ]),
  route(
    'coast',
    [
      { lat: 40.2033, lng: -8.4103, destinationId: 'coimbra' },
      { lat: 41.1579, lng: -8.6291, destinationId: 'porto' },
    ],
    'portugal',
  ),
];
const expeditions = [{ id: 'portugal', itinerary: [{ destinationId: 'lisbon' }] }];

describe('planned routes on the Atlas', () => {
  it('shows none until a place is open', () => {
    expect(plannedRoutesAt(null, routes, expeditions)).toEqual([]);
  });

  it('shows the routes through the place, near it, or on its expedition', () => {
    const ids = plannedRoutesAt(lisbon, routes, expeditions).map((r) => r.id);
    expect(ids).toEqual(['kyoto', 'alfama', 'coast']);
  });

  it('draws them as fine dots with no casing', () => {
    const path = [
      { lat: 0, lng: 0 },
      { lat: 1, lng: 1 },
    ];
    const fine = { id: 'kyoto', points: path, travelMode: 'flight' as const, fine: true };
    const lines = routeFeatures([{ route: fine, path }], 1);
    expect(lines.features[0]?.properties).toMatchObject({ fine: true });
    expect(routeLayers.fine.paint?.['line-width']).toBeLessThan(2);
    expect(routeLayers.casing.filter).toEqual(['!', ['get', 'fine']]);
  });
});
