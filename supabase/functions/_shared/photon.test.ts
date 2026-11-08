import { describe, expect, it } from 'vitest';
import { coarse, GeocodeInputError, parseGeocodeRequest, parsePhoton, photonUrl } from './photon';

// Trimmed from a real Photon response (photon.komoot.io, 2026-11-05).
const lisbonIowa = {
  type: 'Feature',
  properties: {
    osm_type: 'R',
    osm_id: 129082,
    osm_key: 'place',
    osm_value: 'town',
    name: 'Lisbon',
    county: 'Linn',
    state: 'Iowa',
    country: 'United States',
    countrycode: 'US',
    extent: [-91.4050721, 41.9324707, -91.3755045, 41.9033868],
  },
  geometry: { type: 'Point', coordinates: [-91.3854913, 41.9211165] },
};

describe('request validation', () => {
  it('accepts a search and caps the result count', () => {
    expect(parseGeocodeRequest({ mode: 'search', q: '  Lisbon ', limit: 99 })).toEqual({
      mode: 'search',
      q: 'Lisbon',
      near: undefined,
      limit: 10,
    });
  });

  it.each([
    [{ mode: 'search', q: 'a' }, 'Type at least two characters.'],
    [{ mode: 'search', q: 'x'.repeat(201) }, 'That search is too long.'],
    [{ mode: 'search', q: 'Lisbon', near: { lat: 91, lng: 0 } }, 'Invalid position.'],
    [{ mode: 'reverse', at: { lat: 'x', lng: 0 } }, 'Invalid position.'],
    [{ mode: 'nope' }, 'Unknown mode.'],
    [null, 'Send a JSON object.'],
  ])('rejects %j', (body, message) => {
    expect(() => parseGeocodeRequest(body)).toThrow(new GeocodeInputError(message));
  });
});

describe('what leaves the server', () => {
  it('rounds the search position to about 10 km', () => {
    expect(coarse({ lat: 38.72236, lng: -9.13934 })).toEqual({ lat: 38.7, lng: -9.1 });
    const url = new URL(
      photonUrl({ mode: 'search', q: 'café', near: { lat: 38.72236, lng: -9.13934 } }),
    );
    expect(url.searchParams.get('lat')).toBe('38.7');
    expect(url.searchParams.get('lon')).toBe('-9.1');
    expect(url.searchParams.get('q')).toBe('café');
    expect(url.searchParams.get('lang')).toBe('en');
  });

  it('sends nothing but the query, language, limit and coarse position', () => {
    const url = new URL(photonUrl({ mode: 'search', q: 'Lisbon', limit: 5 }));
    expect([...url.searchParams.keys()].sort()).toEqual(['lang', 'limit', 'q']);
  });

  it('reverse lookups go to the reverse endpoint', () => {
    const url = new URL(photonUrl({ mode: 'reverse', at: { lat: 38.72236, lng: -9.13934 } }));
    expect(url.pathname).toBe('/reverse');
    expect(url.searchParams.get('limit')).toBe('1');
  });
});

describe('parsing Photon results', () => {
  it('maps a place, with context that does not repeat the name and a west-south-east-north box', () => {
    expect(parsePhoton({ type: 'FeatureCollection', features: [lisbonIowa] })).toEqual([
      {
        providerId: 'photon',
        placeRef: 'osm:R129082',
        name: 'Lisbon',
        context: 'Iowa, United States',
        kind: 'town',
        countryCode: 'US',
        location: { lat: 41.9211165, lng: -91.3854913 },
        bbox: [-91.4050721, 41.9033868, -91.3755045, 41.9324707],
      },
    ]);
  });

  it('names an address by its street and number', () => {
    const [r] = parsePhoton({
      features: [
        {
          properties: {
            street: 'Rua Augusta',
            housenumber: '24',
            city: 'Lisbon',
            country: 'Portugal',
          },
          geometry: { coordinates: [-9.137, 38.71] },
        },
      ],
    });
    expect(r).toMatchObject({ name: 'Rua Augusta 24', context: 'Lisbon, Portugal' });
  });

  it('skips nameless, malformed and duplicate features', () => {
    const results = parsePhoton({
      features: [
        { properties: {}, geometry: { coordinates: [0, 0] } },
        { properties: { name: 'Bad' }, geometry: { coordinates: ['x', 1] } },
        { properties: { name: 'Off map' }, geometry: { coordinates: [0, 95] } },
        lisbonIowa,
        lisbonIowa,
      ],
    });
    expect(results.map((r) => r.placeRef)).toEqual(['osm:R129082']);
  });

  it('keeps one of several results that would look identical', () => {
    const twin = { ...lisbonIowa, properties: { ...lisbonIowa.properties, osm_id: 999 } };
    expect(parsePhoton({ features: [lisbonIowa, twin] })).toHaveLength(1);
  });

  it('returns nothing for an unexpected body', () => {
    expect(parsePhoton({ error: 'oops' })).toEqual([]);
    expect(parsePhoton(null)).toEqual([]);
  });
});
