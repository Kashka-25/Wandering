-- Journeys: owner-only, only saved journeys reach the server, the recording is fixed once saved,
-- no links to someone else's expedition or route, exported, gone with the account.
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
-- A morning walk through Alfama, simplified to four points.
create function tests.push(id uuid, base text, extra jsonb default '{}') returns jsonb language sql as $$
  select public.sync_push_journeys(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', id, 'base_updated_at', base,
    'payload', jsonb_build_object('id', id, 'title', 'Morning walk', 'notes', null,
      'travel_mode', 'walk', 'source', 'manual', 'status', 'saved',
      'started_at', '2026-04-03T07:00:00Z', 'ended_at', '2026-04-03T07:40:00Z',
      'distance_m', 1480.5, 'moving_s', 2100,
      'path', '[[-9.1366, 38.7101], [-9.1325, 38.7098], [-9.1301, 38.7118], [-9.1305, 38.7155]]'::jsonb,
      'expedition_id', null, 'planned_route_id', null) || extra))) -> 0
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');
insert into public.routes (id, owner_id, name) values
  ('00000000-0000-7000-8000-0000000f00b1', 'bbbbbbbb-0000-4000-8000-000000000002', 'B''s route'),
  ('00000000-0000-7000-8000-0000000f00a1', 'aaaaaaaa-0000-4000-8000-000000000001', 'Alfama on foot');
insert into public.expeditions (id, owner_id, title) values
  ('00000000-0000-7000-8000-0000000e00b1', 'bbbbbbbb-0000-4000-8000-000000000002', 'B''s trip');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table r as select tests.push('00000000-0000-7000-8000-0000000a0001', null,
  '{"planned_route_id": "00000000-0000-7000-8000-0000000f00a1"}') as j;
grant all on r to authenticated;
select is((select j ->> 'status' from r), 'ok', 'A saves a journey that followed A''s planned route');
select is((select extensions.st_npoints(path_simplified::extensions.geometry) from public.journeys
           where id = '00000000-0000-7000-8000-0000000a0001'), 4, 'the server draws the simplified path');
select is((tests.push('00000000-0000-7000-8000-0000000a0001', null,
  '{"planned_route_id": "00000000-0000-7000-8000-0000000f00a1"}')) ->> 'status', 'ok',
  'a retried upload with no base is accepted when identical');

-- Editing: the description changes, the recording does not.
select is((tests.push('00000000-0000-7000-8000-0000000a0001', (select j -> 'row' ->> 'updated_at' from r),
  '{"title": "Alfama before breakfast", "distance_m": 99999, "path": [[0,0],[1,1]]}')) -> 'row' ->> 'title',
  'Alfama before breakfast', 'A renames the journey');
select is((select distance_m from public.journeys where id = '00000000-0000-7000-8000-0000000a0001'), 1480.5::float8,
  'the recorded distance cannot be changed afterwards');

-- Only finished journeys, with sensible shapes
select is((tests.push('00000000-0000-7000-8000-0000000a0002', null, '{"status": "recording"}')) ->> 'status',
  'rejected', 'a journey still being recorded stays on the phone');
select is((tests.push('00000000-0000-7000-8000-0000000a0003', null, '{"status": "pending_review"}')) ->> 'status',
  'rejected', 'an automatic journey awaiting review never reaches the server');
select is((tests.push('00000000-0000-7000-8000-0000000a0004', null, '{"ended_at": "2026-04-03T06:00:00Z"}')) ->> 'status',
  'rejected', 'a journey cannot end before it starts');
select is((tests.push('00000000-0000-7000-8000-0000000a0005', null, '{"path": [[-9.1, 95]]}')) ->> 'status',
  'rejected', 'path points stay on Earth');
select is((tests.push('00000000-0000-7000-8000-0000000a0006', null, '{"moving_s": 99999}')) ->> 'status',
  'rejected', 'moving time cannot exceed the journey''s length');

-- Never someone else's
select is((tests.push('00000000-0000-7000-8000-0000000a0007', null,
  '{"planned_route_id": "00000000-0000-7000-8000-0000000f00b1"}')) ->> 'status', 'rejected',
  'a journey cannot claim B''s planned route');
select is((tests.push('00000000-0000-7000-8000-0000000a0008', null,
  '{"expedition_id": "00000000-0000-7000-8000-0000000e00b1"}')) ->> 'status', 'rejected',
  'a journey cannot join B''s expedition');

select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.journeys), 0, 'B cannot read A''s journeys');
select is(jsonb_array_length(public.sync_pull_journeys()), 0, 'B pulls none of them');
select is((tests.push('00000000-0000-7000-8000-0000000a0001', null)) ->> 'status', 'rejected',
  'B cannot overwrite A''s journey by reusing its id');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(jsonb_array_length(public.export_my_data() -> 'journeys'), 1, 'the export includes the journey');
select ok(public.export_my_data() ? 'routes', 'the export keeps its earlier sections');

reset role;
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is((select count(*)::int from public.journeys where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'journeys go with the account');

select * from finish();
rollback;
