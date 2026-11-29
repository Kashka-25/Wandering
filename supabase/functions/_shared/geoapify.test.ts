import { describe, expect, it } from 'vitest';
import { geoapifyUrl, parseGeoapify } from './geoapify';

// Shaped like Geoapify's documented format=json result (apidocs.geoapify.com, 2026-11-29).
const lisbon = {
  name: 'Lisbon',
  country: 'Portugal',
  country_code: 'pt',
  state: 'Lisbon',
  city: 'Lisbon',
  lon: -9.1365919,
  lat: 38.7077507,
  result_type: 'city',
  formatted: 'Lisbon, Portugal',
  address_line1: 'Lisbon',
  address_line2: 'Portugal',
  category: 'administrative',
  place_id: '51a8e6ab',
  datasource: {
    sourcename: 'openstreetmap',
    attribution: '© OpenStreetMap contributors',
    license: 'Open Database License',
    url: 'https://www.openstreetmap.org/copyright',
  },
  bbox: { lon1: -9.2298356, lat1: 38.6913994, lon2: -9.0863328, lat2: 38.7967584 },
};

describe('what leaves the server', () => {
  it('sends the text, language, limit, format, key and a coarse position bias only', () => {
    const url = new URL(
      geoapifyUrl(
        { mode: 'search', q: 'café', near: { lat: 38.72236, lng: -9.13934 }, limit: 6 },
        'KEY',
      ),
    );
    expect(url.origin + url.pathname).toBe('https://api.geoapify.com/v1/geocode/autocomplete');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      text: 'café',
      lang: 'en',
      format: 'json',
      limit: '6',
      bias: 'proximity:-9.1,38.7',
      apiKey: 'KEY',
    });
  });

  it('leaves the bias out when there is no position', () => {
    const url = new URL(geoapifyUrl({ mode: 'search', q: 'Lisbon' }, 'KEY'));
    expect(url.searchParams.has('bias')).toBe(false);
    expect(url.searchParams.get('limit')).toBe('8');
  });

  it('reverse lookups go to the reverse endpoint with one result', () => {
    const url = new URL(
      geoapifyUrl({ mode: 'reverse', at: { lat: 38.72236, lng: -9.13934 } }, 'K'),
    );
    expect(url.pathname).toBe('/v1/geocode/reverse');
    expect(url.searchParams.get('lat')).toBe('38.72236');
    expect(url.searchParams.get('lon')).toBe('-9.13934');
    expect(url.searchParams.get('limit')).toBe('1');
    expect(url.searchParams.get('format')).toBe('json');
  });
});

describe('parsing Geoapify results', () => {
  it('maps a place, with context that does not repeat the name and a west-south-east-north box', () => {
    expect(parseGeoapify({ results: [lisbon] })).toEqual([
      {
        providerId: 'geoapify',
        placeRef: 'geoapify:51a8e6ab',
        name: 'Lisbon',
        context: 'Portugal',
        kind: 'city',
        countryCode: 'PT',
        location: { lat: 38.7077507, lng: -9.1365919 },
        bbox: [-9.2298356, 38.6913994, -9.0863328, 38.7967584],
      },
    ]);
  });

  it('uses the OpenStreetMap reference when Geoapify includes one', () => {
    const [r] = parseGeoapify({
      results: [{ ...lisbon, datasource: { raw: { osm_type: 'r', osm_id: 5400890 } } }],
    });
    expect(r?.placeRef).toBe('osm:R5400890');
  });

  it('names an address by its street and number, and a sight by its category', () => {
    const [address, sight] = parseGeoapify({
      results: [
        {
          street: 'Rua Augusta',
          housenumber: '24',
          city: 'Lisbon',
          country: 'Portugal',
          lat: 38.71,
          lon: -9.137,
          result_type: 'building',
        },
        {
          name: 'Torre de Belém',
          city: 'Lisbon',
          country: 'Portugal',
          lat: 38.6916,
          lon: -9.216,
          result_type: 'amenity',
          category: 'tourism.sights.tower',
          place_id: 'abc',
        },
      ],
    });
    expect(address).toMatchObject({ name: 'Rua Augusta 24', context: 'Lisbon, Portugal' });
    expect(sight).toMatchObject({ name: 'Torre de Belém', kind: 'tower' });
  });

  it('falls back to the first address line for a nameless result', () => {
    const [r] = parseGeoapify({
      results: [{ address_line1: 'Alfama', country: 'Portugal', lat: 38.71, lon: -9.13 }],
    });
    expect(r?.name).toBe('Alfama');
  });

  it('skips nameless, malformed and duplicate results', () => {
    const results = parseGeoapify({
      results: [
        null,
        { lat: 0, lon: 0 },
        { name: 'Bad', lat: 'x', lon: 1 },
        { name: 'Off map', lat: 95, lon: 0 },
        lisbon,
        lisbon,
        { ...lisbon, place_id: 'other' },
      ],
    });
    expect(results.map((r) => r.placeRef)).toEqual(['geoapify:51a8e6ab']);
  });

  it('returns nothing for an unexpected body', () => {
    expect(parseGeoapify({ statusCode: 401, error: 'Unauthorized' })).toEqual([]);
    expect(parseGeoapify(null)).toEqual([]);
  });
});
