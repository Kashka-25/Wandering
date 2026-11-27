import { createDemoSupabase } from '@/demo/demoSupabase';
import fixture from '@/demo/rowanAvery.json';
import { rowanBirthInput } from '@/demo/rowanBirth';

/** The web demo's stand-in backend: everything answers in the browser, from fictional data. */
describe('web demo data', () => {
  it('is a consistent fictional traveller', () => {
    expect(fixture.profile.display_name).toBe('Rowan Avery');
    expect(fixture.email).toMatch(/@wandering\.test$/);
    const t = fixture.tables;
    expect(t.destinations).toHaveLength(19);
    expect(t.moments).toHaveLength(15);
    expect(t.expeditions).toHaveLength(3);
    expect(t.routes).toHaveLength(4);
    // Every visit, Moment and itinerary stop points at one of Rowan's places.
    const places = new Set(t.destinations.map((d) => d.id));
    for (const v of t.destination_visits) expect(places.has(v.destination_id)).toBe(true);
    for (const m of t.moments)
      if (m.destination_id) expect(places.has(m.destination_id)).toBe(true);
    for (const x of t.expeditions)
      for (const s of x.itinerary) expect(places.has(s.destination_id)).toBe(true);
    // Nothing in the fixture belongs to anyone else.
    expect(JSON.stringify(fixture)).not.toMatch(/supabase\.co|sb_publishable_\w{8}/);
  });
});

describe('demo backend', () => {
  const client = createDemoSupabase();

  it('keeps Rowan signed in', async () => {
    const { data } = await client.auth.getSession();
    expect(data.session?.user.id).toBe(fixture.userId);
  });

  it('acknowledges uploads in the browser without sending them anywhere', async () => {
    const { data } = await client.rpc('sync_push_moments', {
      items: [
        { op: 'upsert', id: 'm1', base_updated_at: null, payload: { id: 'm1', title: 'Hi' } },
      ],
    });
    expect(data).toMatchObject([{ id: 'm1', status: 'ok', row: { id: 'm1', title: 'Hi' } }]);
    expect((await client.rpc('sync_pull_moments', {})).data).toEqual([]);
  });

  it('serves each place its own status history, in order', async () => {
    const vienna = fixture.tables.destinations.find((d) => d.name === 'Vienna');
    const { data } = await client
      .from('destination_status_events')
      .select('from_status, to_status, changed_at')
      .eq('destination_id', vienna?.id)
      .order('changed_at', { ascending: true });
    expect((data as { to_status: string }[]).map((e) => e.to_status)).toEqual([
      'wishlist',
      'planned',
      'in_progress',
    ]);
  });

  it('reads and saves the profile', async () => {
    const { data } = await client
      .from('profiles')
      .update({ bio: 'Trains, always.' })
      .eq('id', fixture.userId)
      .select('id, handle, display_name, bio')
      .single();
    expect(data).toMatchObject({ handle: 'rowan_wanders', bio: 'Trains, always.' });
  });

  it('finds places offline, by name or country, accents optional', async () => {
    const find = async (q: string) =>
      (
        (await client.functions.invoke('geocode', { body: { mode: 'search', q } })).data as {
          results: { name: string }[];
        }
      ).results.map((r) => r.name);
    expect(await find('reykjavik')).toEqual(['Reykjavík']);
    expect(await find('portugal')).toEqual(expect.arrayContaining(['Lisbon', 'Porto']));
  });

  it('turns away what the demo cannot do, plainly', async () => {
    const { error } = await client.rpc('request_account_deletion');
    expect(error?.message).toMatch(/not part of the demo/);
  });
});

describe("Rowan's Celestial Atlas", () => {
  it('has fictional birth details that check out', () => {
    expect(rowanBirthInput()).toMatchObject({
      placeName: 'Edinburgh, Scotland',
      tzName: 'Europe/London',
      utcOffsetSeconds: 0,
      utcInstant: '1991-03-12T07:42:00.000Z',
    });
  });
});
