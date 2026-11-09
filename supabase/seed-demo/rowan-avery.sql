-- Wandering demo data: "Rowan Avery", a fictional traveller. LOCAL STACK ONLY.
-- Loaded by `npm run demo:seed` (scripts/seed-demo.mjs), which creates the account first and
-- passes its id as :'owner'. Everything here is invented: no real person's travels or notes.
--
-- Story (dates, places and counts agree with each other):
--   2024-06  Edinburgh        visited, 2 Moments
--   2024-09  Istanbul         visited, 2 Moments
--   2025-03  Reykjavík        visited, 2 Moments
--   2025-11  Cape Town, Hermanus, Knysna: the completed "Cape Town and the Garden Route" expedition,
--            a driving route, 4 Moments
--   2026-04  Lisbon, Sintra   visited, a walking route through Alfama (and the recorded walk), 3 Moments
--   2026-11  Vienna           in progress now, 2 Moments
--   2027-05  "Portugal by train" (planning): Lisbon → Coimbra → Porto → Braga, with a rail route
--   later    Kyoto (with a long-haul flight route), Torres del Paine (a trek set aside), Banff,
--            Petra on the wishlist; Marrakesh, Hanoi and a Paris bookshop saved
\set ON_ERROR_STOP on
begin;

create temp table p (
  key text primary key, id uuid not null default gen_random_uuid(), name text not null,
  lat float8 not null, lng float8 not null, status public.destination_status not null,
  tags text[] not null default '{}', description text, intention text, notes text,
  added_at timestamptz not null, planned_at timestamptz, started_at timestamptz, visited_at timestamptz
);

insert into p (key, name, lat, lng, status, tags, description, intention, added_at, planned_at, started_at, visited_at) values
  ('edinburgh', 'Edinburgh',          55.9533,  -3.1883, 'visited',  '{city,hills}', 'Old Town closes and a volcano in the middle of the city.', null,
     '2024-02-11 20:15+00', '2024-04-02 19:40+01', null, '2024-06-14 18:00+01'),
  ('istanbul',  'Istanbul',           41.0082,  28.9784, 'visited',  '{city,ferries,food}', 'Two continents, one ferry ticket.', null,
     '2024-03-30 21:05+00', '2024-07-18 08:30+01', null, '2024-09-21 12:00+03'),
  ('reykjavik', 'Reykjavík',          64.1466, -21.9426, 'visited',  '{north,light}', 'Harbour town at the edge of the aurora.', 'See the northern lights once.',
     '2024-10-03 22:10+01', '2025-01-12 10:00+00', null, '2025-03-08 23:30+00'),
  ('capetown',  'Cape Town',         -33.9249,  18.4241, 'visited',  '{coast,mountain}', 'Table Mountain over a working harbour.', null,
     '2025-05-19 21:00+01', '2025-08-03 09:15+01', null, '2025-11-08 16:00+02'),
  ('hermanus',  'Hermanus',          -34.4187,  19.2345, 'visited',  '{coast,whales}', 'Cliff path above Walker Bay.', 'Southern right whales from the shore.',
     '2025-08-03 09:20+01', '2025-08-03 09:20+01', null, '2025-11-12 11:00+02'),
  ('knysna',    'Knysna',            -34.0363,  23.0471, 'visited',  '{lagoon,forest}', 'A lagoon between two sandstone heads.', null,
     '2025-08-03 09:25+01', '2025-08-03 09:25+01', null, '2025-11-15 13:00+02'),
  ('lisbon',    'Lisbon',             38.7223,  -9.1393, 'visited',  '{city,coast,trams}', 'Seven hills, one slow tram.', null,
     '2025-12-01 20:30+00', '2026-01-20 19:00+00', null, '2026-04-02 10:00+01'),
  ('sintra',    'Sintra',             38.7978,  -9.3906, 'visited',  '{palaces,forest}', 'Mist in the hills above the coast.', null,
     '2026-01-20 19:05+00', '2026-01-20 19:05+00', null, '2026-04-04 09:30+01'),
  ('vienna',    'Vienna',             48.2082,  16.3738, 'in_progress', '{city,cafes,music}', 'Coffee houses and a late-autumn concert season.', 'A week of slow mornings and one concert.',
     '2026-07-14 21:40+02', '2026-09-02 08:10+02', '2026-11-06 15:20+01', null),
  ('coimbra',   'Coimbra',            40.2033,  -8.4103, 'planned',  '{university,library}', 'The old university library above the Mondego.', null,
     '2026-04-05 21:00+01', '2026-10-11 20:30+01', null, null),
  ('porto',     'Porto',              41.1579,  -8.6291, 'planned',  '{city,river}', 'Bridges over the Douro.', null,
     '2026-04-05 21:02+01', '2026-10-11 20:30+01', null, null),
  ('braga',     'Braga',              41.5454,  -8.4265, 'planned',  '{churches,hills}', null, null,
     '2026-10-11 20:25+01', '2026-10-11 20:31+01', null, null),
  ('kyoto',     'Kyoto',              35.0116, 135.7681, 'wishlist', '{temples,spring}', 'Cherry blossom along the Philosopher''s Path.', 'Go in early April.',
     '2024-01-05 22:00+00', null, null, null),
  ('torres',    'Torres del Paine',  -50.9423, -73.4068, 'wishlist', '{mountains,hiking}', 'The W Trek, five days of granite towers.', null,
     '2025-01-30 21:45+00', null, null, null),
  ('banff',     'Banff',              51.1784, -115.5708, 'wishlist', '{mountains,lakes}', 'Turquoise lakes under the Rockies.', null,
     '2026-02-17 20:20+00', null, null, null),
  ('petra',     'Petra',              30.3285,  35.4444, 'wishlist', '{history,desert}', 'The Siq at first light.', null,
     '2026-06-01 22:00+01', null, null, null),
  ('marrakesh', 'Marrakesh',          31.6295,  -7.9811, 'saved',    '{markets,gardens}', 'A riad recommended by a friend.', null,
     '2026-04-06 18:00+01', null, null, null),
  ('hanoi',     'Hanoi',              21.0278, 105.8342, 'saved',    '{food,streets}', 'Street food in the Old Quarter.', null,
     '2025-06-22 21:10+01', null, null, null),
  ('bookshop',  'Shakespeare and Company, Paris', 48.8526, 2.3471, 'saved', '{books}', 'The bookshop across the river from Notre-Dame.', null,
     '2024-11-09 19:00+00', null, null, null);

insert into public.destinations (id, owner_id, name, location, status, tags, description, intention, created_at, updated_at)
select id, :'owner'::uuid, name, extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography,
       status, tags, description, intention, added_at,
       greatest(added_at, coalesce(planned_at, added_at), coalesce(started_at, added_at), coalesce(visited_at, added_at))
from p;

-- Status history with the real dates (the trigger logged everything as "now"; replace it).
delete from public.destination_status_events where owner_id = :'owner'::uuid;
insert into public.destination_status_events (destination_id, owner_id, from_status, to_status, changed_at)
select id, :'owner'::uuid, null::public.destination_status,
       (case when status = 'saved' then 'saved' else 'wishlist' end)::public.destination_status, added_at from p
union all
select id, :'owner'::uuid, 'wishlist'::public.destination_status, 'planned'::public.destination_status, planned_at
from p where planned_at is not null
union all
select id, :'owner'::uuid, 'planned'::public.destination_status, 'in_progress'::public.destination_status, started_at
from p where started_at is not null
union all
select id, :'owner'::uuid, 'planned'::public.destination_status, 'visited'::public.destination_status, visited_at
from p where visited_at is not null;

-- Visits: one per visited place (Lisbon twice: a day trip out to Sintra and back), plus the current stay.
insert into public.destination_visits (id, owner_id, destination_id, arrived_at, left_at, notes)
select gen_random_uuid(), :'owner'::uuid, p.id, v.arrived, v.left_at, v.notes
from p join (values
  ('edinburgh', timestamptz '2024-06-14 18:00+01', timestamptz '2024-06-18 10:00+01', 'Four days, mostly on foot.'),
  ('istanbul',  timestamptz '2024-09-21 12:00+03', timestamptz '2024-09-26 09:00+03', null),
  ('reykjavik', timestamptz '2025-03-07 14:00+00', timestamptz '2025-03-11 08:00+00', 'Aurora on the third night.'),
  ('capetown',  timestamptz '2025-11-08 16:00+02', timestamptz '2025-11-12 09:00+02', null),
  ('hermanus',  timestamptz '2025-11-12 11:00+02', timestamptz '2025-11-14 10:00+02', null),
  ('knysna',    timestamptz '2025-11-15 13:00+02', timestamptz '2025-11-17 11:00+02', null),
  ('lisbon',    timestamptz '2026-04-02 10:00+01', timestamptz '2026-04-04 08:30+01', null),
  ('sintra',    timestamptz '2026-04-04 09:30+01', timestamptz '2026-04-04 18:30+01', 'Day trip by train.'),
  ('lisbon',    timestamptz '2026-04-04 19:00+01', timestamptz '2026-04-07 11:00+01', null),
  ('vienna',    timestamptz '2026-11-06 15:20+01', null, null)
) v(key, arrived, left_at, notes) using (key);

-- Moments, spread across the trips. Times are local to each place.
insert into public.moments (id, owner_id, title, body, location, place_name, occurred_at, tz, tags, destination_id, created_at, updated_at)
select gen_random_uuid(), :'owner'::uuid, m.title, m.body,
       extensions.st_setsrid(extensions.st_makepoint(coalesce(m.lng, p.lng), coalesce(m.lat, p.lat)), 4326)::extensions.geography,
       coalesce(m.place_name, p.name), m.at,
       -- Written where it happened, so it reads in that place's time.
       case p.key when 'edinburgh' then 'Europe/London' when 'istanbul' then 'Europe/Istanbul'
                  when 'reykjavik' then 'Atlantic/Reykjavik' when 'vienna' then 'Europe/Vienna'
                  when 'lisbon' then 'Europe/Lisbon' when 'sintra' then 'Europe/Lisbon'
                  else 'Africa/Johannesburg' end,
       m.tags, p.id, m.at, m.at
from p join (values
  ('edinburgh', 'Arthur''s Seat before the rain', 'Climbed at seven. The whole city below, then a curtain of rain rolling in from the Forth. Ran down laughing.', timestamptz '2024-06-15 07:40+01', '{hills,morning}'::text[], 55.9441::float8, -3.1618::float8, 'Arthur''s Seat'),
  ('edinburgh', 'A closes and a ghost story', 'Mary King''s Close: stairs under the Royal Mile, and a guide who never blinked.', timestamptz '2024-06-16 20:30+01', '{history}'::text[], null, null, null),
  ('istanbul',  'Ferry between continents', 'Twenty minutes from Europe to Asia with a glass of tea. Gulls followed the whole way.', timestamptz '2024-09-22 17:45+03', '{ferries,sunset}'::text[], 41.0170, 28.9760, 'Eminönü ferry'),
  ('istanbul',  'Spice market, too much saffron', 'Bought far more than any kitchen needs. The stall owner wrote the recipe on the bag.', timestamptz '2024-09-24 11:10+03', '{food,markets}'::text[], null, null, null),
  ('reykjavik', 'Green over the harbour', 'Third night lucky. A pale green ribbon that turned into curtains. Fingers too cold for photos, so this is the record.', timestamptz '2025-03-09 23:20+00', '{aurora,night}'::text[], 64.1505, -21.9358, 'Old Harbour'),
  ('reykjavik', 'Hot pot at minus four', 'The outdoor pool steaming in the snow. Everyone talking about the weather like it was gossip.', timestamptz '2025-03-10 08:05+00', '{pools,morning}'::text[], null, null, null),
  ('capetown',  'Table Mountain, cloth on', 'The cloud poured over the edge like a slow waterfall. Cable car closed, walked Platteklip instead.', timestamptz '2025-11-09 15:20+02', '{mountains}'::text[], -33.9628, 18.4098, 'Table Mountain'),
  ('capetown',  'Bo-Kaap colours', 'Pink, lime, turquoise houses in a row, and the smell of koeksisters from a doorway.', timestamptz '2025-11-10 10:40+02', '{streets,food}'::text[], null, null, null),
  ('hermanus',  'Whales from the cliff path', 'Three southern rights rolling just past the rocks. A calf breached twice. Nobody on the path said a word.', timestamptz '2025-11-13 09:15+02', '{whales,coast}'::text[], null, null, null),
  ('knysna',    'Between the Heads', 'Watched the tide push through the gap in the sandstone. Oysters for lunch, then a long nap.', timestamptz '2025-11-16 13:30+02', '{lagoon}'::text[], -34.0828, 23.0603, 'Knysna Heads'),
  ('lisbon',    'Tram 28 at first light', 'The tram climbed Alfama before the city woke. Pastel de nata for breakfast, still warm.', timestamptz '2026-04-02 07:40+01', '{trams,morning}'::text[], null, null, null),
  ('lisbon',    'Miradouro at dusk', 'Orange roofs, one guitar somewhere below. Stayed until the lamps came on.', timestamptz '2026-04-03 19:55+01', '{views,sunset}'::text[], 38.7155, -9.1305, 'Miradouro da Graça'),
  ('sintra',    'Lost in the fog garden', 'Pena Palace appeared and vanished in the mist three times before lunch.', timestamptz '2026-04-04 11:15+01', '{palaces}'::text[], 38.7876, -9.3906, 'Pena Palace'),
  ('vienna',    'Café Central, rain on the windows', 'Melange and a slice of Sachertorte. Wrote postcards I may never send.', timestamptz '2026-11-07 10:30+01', '{cafes,rain}'::text[], 48.2104, 16.3655, 'Café Central'),
  ('vienna',    'Standing room at the opera', 'Ten euros, three hours on my feet, and the whole house holding its breath in the last act.', timestamptz '2026-11-08 22:40+01', '{music,night}'::text[], 48.2030, 16.3691, 'Vienna State Opera')
) m(key, title, body, at, tags, lat, lng, place_name) using (key);

-- Expeditions.
create temp table x (key text primary key, id uuid not null default gen_random_uuid());
insert into x (key) values ('cape'), ('portugal'), ('patagonia');

insert into public.expeditions (id, owner_id, title, description, region_name, start_date, end_date, budget_amount,
                                budget_currency, intention, prep_notes, status, itinerary, checklist, companions,
                                created_at, updated_at)
values
  ((select id from x where key = 'cape'), :'owner'::uuid, 'Cape Town and the Garden Route',
   'Ten days from the Cape along the southern coast.', 'Western Cape, South Africa', '2025-11-08', '2025-11-17', 24000, 'ZAR',
   'Mountains, whales and a slow coastal drive.', 'Rental car booked from the airport. Keep fuel above half on the N2.',
   'completed',
   jsonb_build_array(
     jsonb_build_object('destination_id', (select id from p where key = 'capetown'), 'arrive', '2025-11-08', 'depart', '2025-11-12'),
     jsonb_build_object('destination_id', (select id from p where key = 'hermanus'), 'arrive', '2025-11-12', 'depart', '2025-11-14', 'notes', 'Whale season: walk the cliff path early'),
     jsonb_build_object('destination_id', (select id from p where key = 'knysna'), 'arrive', '2025-11-15', 'depart', '2025-11-17')),
   '[{"id":"cape-1","label":"International driving permit","done":true},{"id":"cape-2","label":"Binoculars for the whales","done":true},{"id":"cape-3","label":"Book Table Mountain cable car","done":true}]',
   '[{"name":"Noor"}]', '2025-08-03 09:30+01', '2025-11-18 20:00+02'),
  ((select id from x where key = 'portugal'), :'owner'::uuid, 'Portugal by train',
   'Up the coast from Lisbon to the Minho, without a car.', 'Portugal', '2027-05-01', '2027-05-14', 1200, 'EUR',
   'Slow travel: rivers, libraries and long lunches.', 'Regional trains are cheaper bought at the station. Coimbra library tickets sell out.',
   'planning',
   jsonb_build_array(
     jsonb_build_object('destination_id', (select id from p where key = 'lisbon'), 'arrive', '2027-05-01', 'depart', '2027-05-04'),
     jsonb_build_object('destination_id', (select id from p where key = 'coimbra'), 'arrive', '2027-05-04', 'depart', '2027-05-07', 'notes', 'Joanina Library, morning slot'),
     jsonb_build_object('destination_id', (select id from p where key = 'porto'), 'arrive', '2027-05-07', 'depart', '2027-05-11'),
     jsonb_build_object('destination_id', (select id from p where key = 'braga'), 'arrive', '2027-05-11', 'depart', '2027-05-14')),
   '[{"id":"pt-1","label":"Rail pass","done":true},{"id":"pt-2","label":"Book the Coimbra guesthouse","done":false},{"id":"pt-3","label":"Joanina Library tickets","done":false},{"id":"pt-4","label":"Pack a rain jacket","done":false}]',
   '[{"name":"Maya"}]', '2026-10-11 20:35+01', '2026-10-30 21:15+00'),
  ((select id from x where key = 'patagonia'), :'owner'::uuid, 'The W Trek',
   'Five days through Torres del Paine.', 'Patagonia, Chile', '2026-02-10', '2026-02-15', 1800, 'USD',
   'Granite towers and glacier lakes.', 'Refugios fill up a year ahead; try again for 2028.',
   'abandoned',
   jsonb_build_array(jsonb_build_object('destination_id', (select id from p where key = 'torres'))),
   '[{"id":"w-1","label":"Refugio bookings","done":false},{"id":"w-2","label":"Break in the new boots","done":true}]',
   '[]', '2025-01-30 21:50+00', '2025-04-02 19:00+01');

-- Routes: a coastal drive (done), a walk through Alfama, the rail plan, and a someday flight.
insert into public.routes (id, owner_id, expedition_id, name, travel_mode, notes, waypoints, created_at, updated_at)
values
  (gen_random_uuid(), :'owner'::uuid, (select id from x where key = 'cape'), 'The Garden Route drive', 'drive',
   'Stop at Sir Lowry''s Pass for the view back over False Bay.',
   jsonb_build_array(
     (select jsonb_build_object('lat', lat, 'lng', lng, 'label', name, 'destination_id', id) from p where key = 'capetown'),
     jsonb_build_object('lat', -34.1532, 'lng', 18.9817, 'label', 'Sir Lowry''s Pass'),
     (select jsonb_build_object('lat', lat, 'lng', lng, 'label', name, 'destination_id', id) from p where key = 'hermanus'),
     jsonb_build_object('lat', -34.4252, 'lng', 20.8517, 'label', 'Swellendam'),
     (select jsonb_build_object('lat', lat, 'lng', lng, 'label', name, 'destination_id', id) from p where key = 'knysna')),
   '2025-08-04 20:00+01', '2025-11-05 19:00+02'),
  (gen_random_uuid(), :'owner'::uuid, null, 'Alfama on foot', 'walk', 'Start early, before the tour groups.',
   jsonb_build_array(
     jsonb_build_object('lat', 38.7101, 'lng', -9.1366, 'label', 'Praça do Comércio'),
     jsonb_build_object('lat', 38.7098, 'lng', -9.1325, 'label', 'Lisbon Cathedral'),
     jsonb_build_object('lat', 38.7118, 'lng', -9.1301, 'label', 'Miradouro de Santa Luzia'),
     jsonb_build_object('lat', 38.7139, 'lng', -9.1335, 'label', 'São Jorge Castle'),
     jsonb_build_object('lat', 38.7155, 'lng', -9.1305, 'label', 'Miradouro da Graça')),
   '2026-03-28 21:00+01', '2026-03-28 21:20+01'),
  (gen_random_uuid(), :'owner'::uuid, (select id from x where key = 'portugal'), 'Up the coast by rail', 'transit',
   'Window seat on the left for the Mondego.',
   jsonb_build_array(
     (select jsonb_build_object('lat', lat, 'lng', lng, 'label', name, 'destination_id', id) from p where key = 'lisbon'),
     (select jsonb_build_object('lat', lat, 'lng', lng, 'label', name, 'destination_id', id) from p where key = 'coimbra'),
     (select jsonb_build_object('lat', lat, 'lng', lng, 'label', name, 'destination_id', id) from p where key = 'porto'),
     (select jsonb_build_object('lat', lat, 'lng', lng, 'label', name, 'destination_id', id) from p where key = 'braga')),
   '2026-10-12 19:00+01', '2026-10-30 21:20+00'),
  (gen_random_uuid(), :'owner'::uuid, null, 'The long way to Kyoto', 'flight', 'Stopover in Reykjavík on the way out.',
   jsonb_build_array(
     (select jsonb_build_object('lat', lat, 'lng', lng, 'label', name, 'destination_id', id) from p where key = 'lisbon'),
     (select jsonb_build_object('lat', lat, 'lng', lng, 'label', name, 'destination_id', id) from p where key = 'reykjavik'),
     (select jsonb_build_object('lat', lat, 'lng', lng, 'label', name, 'destination_id', id) from p where key = 'kyoto')),
   '2026-06-20 22:00+01', '2026-06-20 22:10+01');

-- A recorded journey: the Alfama walk, done on the second morning in Lisbon, following the plan.
insert into public.journeys (id, owner_id, planned_route_id, title, notes, travel_mode, source, status,
                             started_at, ended_at, distance_m, moving_s, path, created_at, updated_at)
select gen_random_uuid(), :'owner'::uuid, r.id, 'Alfama before breakfast',
  'Took the long way up to the castle. The city was still asleep.', 'walk', 'manual', 'saved',
  '2026-04-03 07:05+01', '2026-04-03 08:20+01', 2140, 3480,
  '[[-9.1366,38.7101],[-9.1352,38.7096],[-9.1338,38.7097],[-9.1325,38.7098],[-9.1314,38.7104],
    [-9.1306,38.7111],[-9.1301,38.7118],[-9.1311,38.7124],[-9.1323,38.7131],[-9.1335,38.7139],
    [-9.1327,38.7146],[-9.1316,38.7151],[-9.1305,38.7155]]'::jsonb,
  '2026-04-03 08:21+01', '2026-04-03 08:21+01'
from public.routes r where r.owner_id = :'owner'::uuid and r.name = 'Alfama on foot';

update public.profiles set bio = 'Slow traveller. Trains over planes when I can.' where id = :'owner'::uuid;

commit;

select (select count(*) from public.destinations where owner_id = :'owner'::uuid) as places,
       (select count(*) from public.destination_visits where owner_id = :'owner'::uuid) as visits,
       (select count(*) from public.moments where owner_id = :'owner'::uuid) as moments,
       (select count(*) from public.expeditions where owner_id = :'owner'::uuid) as expeditions,
       (select count(*) from public.routes where owner_id = :'owner'::uuid) as routes,
       (select count(*) from public.journeys where owner_id = :'owner'::uuid) as journeys;
