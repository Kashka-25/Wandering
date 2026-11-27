import { describe, expect, it } from 'vitest';
import {
  formatOffset,
  parseOffset,
  resolveBirthTime,
  resolveBirthWindow,
  zoneForPlace,
  type LocalBirth,
} from './birthTime';

const SYDNEY = { lat: -33.8688, lng: 151.2093 };
const LONDON = { lat: 51.5072, lng: -0.1276 };
const BRISBANE = { lat: -27.4698, lng: 153.0251 };
const KOLKATA = { lat: 22.5726, lng: 88.3639 };
const KATHMANDU = { lat: 27.7172, lng: 85.324 };
const NEW_YORK = { lat: 40.7128, lng: -74.006 };

function ok(birth: LocalBirth) {
  const r = resolveBirthTime(birth);
  if (r.status !== 'ok') throw new Error(`expected ok, got ${r.status}`);
  return r;
}

describe('finding the time zone from the birthplace', () => {
  it.each([
    [SYDNEY, 'Australia/Sydney'],
    [LONDON, 'Europe/London'],
    [BRISBANE, 'Australia/Brisbane'],
    [KATHMANDU, 'Asia/Kathmandu'],
  ])('%o is in %s', (p, zone) => {
    expect(zoneForPlace(p.lat, p.lng)).toBe(zone);
  });
});

describe('local birth time to UTC, with history', () => {
  it.each([
    [
      'Sydney in summer (AEDT)',
      SYDNEY,
      '1990-01-15',
      '14:00',
      '1990-01-15T03:00:00.000Z',
      'AEDT',
      39600,
    ],
    [
      'Sydney in winter (AEST)',
      SYDNEY,
      '1990-07-15',
      '14:00',
      '1990-07-15T04:00:00.000Z',
      'AEST',
      36000,
    ],
    [
      'London in wartime double summer time',
      LONDON,
      '1941-06-15',
      '12:00',
      '1941-06-15T10:00:00.000Z',
      'BDST',
      7200,
    ],
    ['London in winter', LONDON, '1985-01-10', '09:30', '1985-01-10T09:30:00.000Z', 'GMT', 0],
    [
      "Queensland's one daylight-saving summer",
      BRISBANE,
      '1971-12-15',
      '12:00',
      '1971-12-15T01:00:00.000Z',
      'AEDT',
      39600,
    ],
    [
      'Queensland without daylight saving',
      BRISBANE,
      '1995-01-15',
      '12:00',
      '1995-01-15T02:00:00.000Z',
      'AEST',
      36000,
    ],
    [
      'Queensland in its 1989–92 daylight-saving trial',
      BRISBANE,
      '1990-01-15',
      '12:00',
      '1990-01-15T01:00:00.000Z',
      'AEDT',
      39600,
    ],
    [
      'Kolkata, half an hour',
      KOLKATA,
      '1990-03-03',
      '06:00',
      '1990-03-03T00:30:00.000Z',
      'IST',
      19800,
    ],
    [
      'Kathmandu before 1986',
      KATHMANDU,
      '1985-06-01',
      '12:00',
      '1985-06-01T06:30:00.000Z',
      '+0530',
      19800,
    ],
    [
      'Kathmandu after 1986',
      KATHMANDU,
      '1987-06-01',
      '12:00',
      '1987-06-01T06:15:00.000Z',
      '+0545',
      20700,
    ],
    [
      'New York under the 2007 rule (EDT from 11 March)',
      NEW_YORK,
      '2007-03-20',
      '12:00',
      '2007-03-20T16:00:00.000Z',
      'EDT',
      -14400,
    ],
    [
      'New York under the old rule (EST until April)',
      NEW_YORK,
      '2006-03-20',
      '12:00',
      '2006-03-20T17:00:00.000Z',
      'EST',
      -18000,
    ],
  ])('%s', (_label, place, date, time, utc, abbreviation, offsetSeconds) => {
    const r = ok({ ...place, date, time });
    expect(r.utc.toISOString()).toBe(utc);
    expect(r.abbreviation).toBe(abbreviation);
    expect(r.offsetSeconds).toBe(offsetSeconds);
    expect(r.overridden).toBe(false);
  });

  it('uses local mean time before standard time began', () => {
    const r = ok({ ...SYDNEY, date: '1890-01-01', time: '12:00' });
    expect(r.abbreviation).toBe('LMT');
    expect(formatOffset(r.offsetSeconds)).toBe('UTC+10:04:52');
    expect(r.utc.toISOString()).toBe('1890-01-01T01:55:08.000Z');
  });

  it('asks which one when the clock time happened twice (clocks went back)', () => {
    const r = resolveBirthTime({ ...SYDNEY, date: '2023-04-02', time: '02:30' });
    expect(r.status).toBe('ambiguous');
    if (r.status !== 'ambiguous') return;
    expect(r.readings.map((x) => [x.utc.toISOString(), x.abbreviation])).toEqual([
      ['2023-04-01T15:30:00.000Z', 'AEDT'],
      ['2023-04-01T16:30:00.000Z', 'AEST'],
    ]);
    expect(ok({ ...SYDNEY, date: '2023-04-02', time: '02:30', fold: 'later' }).abbreviation).toBe(
      'AEST',
    );
  });

  it('says so when the clock time never happened (clocks went forward)', () => {
    const r = resolveBirthTime({ ...SYDNEY, date: '2023-10-01', time: '02:30' });
    expect(r.status).toBe('skipped');
    if (r.status !== 'skipped') return;
    expect(r.before.abbreviation).toBe('AEST');
    expect(r.after.abbreviation).toBe('AEDT');
  });

  it('accepts an offset the person knows better', () => {
    const r = ok({ ...LONDON, date: '1941-06-15', time: '12:00', overrideOffsetSeconds: 3600 });
    expect(r.utc.toISOString()).toBe('1941-06-15T11:00:00.000Z');
    expect(r.overridden).toBe(true);
  });

  it('refuses dates and times that are not real', () => {
    expect(() => resolveBirthTime({ ...SYDNEY, date: '1990-02-30', time: '10:00' })).toThrow(
      /isn't a real date/,
    );
    expect(() => resolveBirthTime({ ...SYDNEY, date: '1990-02-03', time: '25:00' })).toThrow();
    expect(() => resolveBirthTime({ ...SYDNEY, date: '3/2/1990', time: '10:00' })).toThrow(
      /1990-04-21/,
    );
  });
});

describe('offsets in words', () => {
  it.each([
    [36000, 'UTC+10:00'],
    [-18000, 'UTC−05:00'],
    [20700, 'UTC+05:45'],
    [0, 'UTC+00:00'],
  ])('%i → %s', (s, text) => expect(formatOffset(s)).toBe(text));
});

describe('offsets people type', () => {
  it.each([
    ['+10', 36000],
    ['+10:00', 36000],
    ['UTC+10:04:52', 36292],
    ['-5:30', -19800],
    ['−05:00', -18000],
    ['GMT+0545', 20700],
  ])('%s', (text, seconds) => expect(parseOffset(text)).toBe(seconds));

  it.each(['10', '+15', '+10:75', 'Sydney', ''])('refuses %s', (text) =>
    expect(parseOffset(text)).toBeNull(),
  );
});

describe('time windows', () => {
  it('uses the middle of the window, and keeps both ends', () => {
    const r = resolveBirthWindow({ ...SYDNEY, date: '1990-01-15' }, '06:00', '09:00');
    expect(r.utc.toISOString()).toBe('1990-01-14T20:30:00.000Z');
    expect(r.start.toISOString()).toBe('1990-01-14T19:00:00.000Z');
    expect(r.end.toISOString()).toBe('1990-01-14T22:00:00.000Z');
    expect(r.abbreviation).toBe('AEDT');
  });

  it('copes with a window over a clock change', () => {
    const r = resolveBirthWindow({ ...SYDNEY, date: '2023-10-01' }, '01:00', '04:00');
    expect(r.start.toISOString()).toBe('2023-09-30T15:00:00.000Z');
    expect(r.end.toISOString()).toBe('2023-09-30T17:00:00.000Z');
  });
});
