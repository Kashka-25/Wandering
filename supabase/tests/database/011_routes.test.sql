-- Routes: owner-only, synced with version checks, waypoint shapes enforced, line and distance
-- derived on the server, no links to other people's places or expeditions, exported.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create schema tests;
grant usage on schema tests to authenticated;
create function tests.login_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- Lisbon → Coimbra → Porto by train.
create function tests.push(id uuid, base text, extra jsonb default '{}') returns jsonb language sql as $$
  select public.sync_push_routes(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', id, 'base_updated_at', base,
    'payload', jsonb_build_object('id', id, 'expedition_id', null, 'name', 'Down the coast',
      'travel_mode', 'transit', 'notes', 'Window seat',
      'waypoints', '[{"lat": 38.7223, "lng": -9.1393, "label": "Lisbon"},
                     {"lat": 40.2033, "lng": -8.4103},
                     {"lat": 41.1579, "lng": -8.6291, "label": "Porto"}]'::jsonb) || extra))) -> 0
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');

-- B's own place and expedition, which A must not be able to point at.
insert into public.destinations (id, owner_id, name, location) values
  ('00000000-0000-7000-8000-0000000000b1', 'bbbbbbbb-0000-4000-8000-000000000002', 'B''s secret cove',
   extensions.st_setsrid(extensions.st_makepoint(-8.9, 38.5), 4326)::extensions.geography),
  ('00000000-0000-7000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-000000000001', 'Lisbon',
   extensions.st_setsrid(extensions.st_makepoint(-9.1393, 38.7223), 4326)::extensions.geography);
insert into public.expeditions (id, owner_id, title) values
  ('00000000-0000-7000-8000-0000000e00b1', 'bbbbbbbb-0000-4000-8000-000000000002', 'B''s trip'),
  ('00000000-0000-7000-8000-0000000e00a1', 'aaaaaaaa-0000-4000-8000-000000000001', 'Portugal by train');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table r as select tests.push('00000000-0000-7000-8000-0000000f0001', null) as j;
grant all on r to authenticated;
select is((select j ->> 'status' from r), 'ok', 'A creates a route');
select ok((select (j -> 'row' ->> 'distance_m')::float8 between 270000 and 290000 from r),
  'the server works out the geodesic distance (about 280 km via Coimbra)');
select is((select extensions.st_npoints(path::extensions.geometry) from public.routes
           where id = '00000000-0000-7000-8000-0000000f0001'), 3, 'the line goes through every waypoint');
select is((select j -> 'row' -> 'waypoints' -> 2 ->> 'label' from r), 'Porto', 'the waypoints round-trip in order');
select is((tests.push('00000000-0000-7000-8000-0000000f0001', null)) ->> 'status', 'ok',
  'a retried upload with no base is accepted when identical');
select is((tests.push('00000000-0000-7000-8000-0000000f0001', '2000-01-01T00:00:00Z',
  '{"name": "Changed"}')) ->> 'status', 'conflict', 'an edit from an old version is a conflict');
select is((tests.push('00000000-0000-7000-8000-0000000f0001', (select j -> 'row' ->> 'updated_at' from r),
  '{"waypoints": [{"lat": 38.7223, "lng": -9.1393}]}')) -> 'row' ->> 'distance_m', '0.0',
  'one waypoint left means no line and no distance yet');

-- Links to A's own things
select is((tests.push('00000000-0000-7000-8000-0000000f0002', null,
  '{"expedition_id": "00000000-0000-7000-8000-0000000e00a1",
    "waypoints": [{"lat": 38.7223, "lng": -9.1393, "destination_id": "00000000-0000-7000-8000-0000000000a1"},
                  {"lat": 41.1579, "lng": -8.6291}]}')) ->> 'status', 'ok',
  'a route can belong to A''s expedition and start at A''s place');
select is((tests.push('00000000-0000-7000-8000-0000000f0003', null,
  '{"waypoints": [{"lat": 1, "lng": 1, "destination_id": "00000000-0000-7000-8000-00000000dead"}]}')) ->> 'status',
  'ok', 'a link to a place that no longer exists is kept (the waypoint has its own position)');

-- Never someone else's
select is((tests.push('00000000-0000-7000-8000-0000000f0004', null,
  '{"waypoints": [{"lat": 38.5, "lng": -8.9, "destination_id": "00000000-0000-7000-8000-0000000000b1"}]}')) ->> 'status',
  'rejected', 'a waypoint cannot point at B''s place');
select is((tests.push('00000000-0000-7000-8000-0000000f0005', null,
  '{"expedition_id": "00000000-0000-7000-8000-0000000e00b1"}')) ->> 'status', 'rejected',
  'a route cannot join B''s expedition');

-- Waypoint shapes
select is((tests.push('00000000-0000-7000-8000-0000000f0006', null,
  '{"waypoints": [{"lat": 95, "lng": 0}]}')) ->> 'status', 'rejected', 'latitudes stay on Earth');
select is((tests.push('00000000-0000-7000-8000-0000000f0007', null,
  '{"waypoints": [{"lat": 0, "lng": 0, "owner": "x"}]}')) ->> 'status', 'rejected', 'waypoints carry no extra keys');
select is((tests.push('00000000-0000-7000-8000-0000000f0008', null,
  jsonb_build_object('waypoints', (select jsonb_agg(jsonb_build_object('lat', 0, 'lng', g)) from generate_series(1, 101) g))))
  ->> 'status', 'rejected', 'up to 100 waypoints');
select is((tests.push('00000000-0000-7000-8000-0000000f0009', null, '{"name": "  "}')) ->> 'status', 'rejected',
  'a route needs a name');
select is((tests.push('00000000-0000-7000-8000-0000000f000a', null, '{"travel_mode": "teleport"}')) ->> 'status',
  'rejected', 'only known travel modes');

-- B sees nothing
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.routes), 0, 'B cannot read A''s routes');
select is(jsonb_array_length(public.sync_pull_routes()), 0, 'B pulls none of them');
select is((tests.push('00000000-0000-7000-8000-0000000f0001', null)) ->> 'status', 'rejected',
  'B cannot overwrite A''s route by reusing its id');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(jsonb_array_length(public.sync_pull_routes()), 3, 'A pulls the three routes');
select is(jsonb_array_length(public.export_my_data() -> 'routes'), 3, 'the export includes the routes');
select is(jsonb_array_length(public.export_my_data() -> 'expeditions'), 1, 'the export keeps its earlier sections');

reset role;
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is((select count(*)::int from public.routes where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'routes go with the account');

select * from finish();
rollback;
