import { buildClusterIndex, nearestCopy, viewportCenterLng, type MapPin } from './clusters';

const fiji: MapPin = {
  kind: 'place',
  id: 'fiji',
  name: 'Suva',
  location: { lat: -18.14, lng: 178.44 },
  status: 'wishlist',
};
const samoa: MapPin = {
  kind: 'place',
  id: 'samoa',
  name: 'Apia',
  location: { lat: -13.83, lng: -171.76 },
  status: 'wishlist',
};
const lisbon: MapPin = {
  kind: 'place',
  id: 'lisbon',
  name: 'Lisbon',
  location: { lat: 38.72, lng: -9.14 },
  status: 'visited',
};

describe('a map that wraps all the way round', () => {
  it('finds the middle of a view, also across the antimeridian', () => {
    expect(viewportCenterLng([-10, -5, 10, 5])).toBe(0);
    expect(viewportCenterLng([170, -5, -170, 5])).toBe(180);
    expect(viewportCenterLng([350, -5, 370, 5])).toBe(360);
  });

  it('moves a longitude onto the nearest copy of the world', () => {
    expect(nearestCopy(-171.76, 180)).toBeCloseTo(188.24, 6);
    expect(nearestCopy(-9.14, 360)).toBeCloseTo(350.86, 6);
    expect(nearestCopy(-9.14, 0)).toBe(-9.14);
  });

  it('keeps Pacific neighbours side by side when the view crosses 180°', () => {
    const items = buildClusterIndex([fiji, samoa])({ bounds: [170, -25, -165, -5], zoom: 6 });
    const lngs = items.map((i) => i.lngLat[0]).sort((a, b) => a - b);
    expect(lngs).toEqual([178.44, expect.closeTo(188.24, 6)]);
  });

  it('shows places on the copy of the world being looked at, after a full turn east', () => {
    const items = buildClusterIndex([lisbon])({ bounds: [330, 20, 390, 50], zoom: 4 });
    expect(items).toHaveLength(1);
    expect(items[0]!.lngLat[0]).toBeCloseTo(350.86, 6);
  });
});
