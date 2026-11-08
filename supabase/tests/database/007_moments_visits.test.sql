-- Moments and visits: owner-only, never pointing at someone else's place, synced with conflicts and
-- tombstones, exported, and deleted with the account. Moments have no way to be shared.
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
create function tests.moment(id uuid, title text, base text default null, extra jsonb default '{}') returns jsonb
language sql as $$
  select public.sync_push_moments(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', id, 'base_updated_at', base,
    'payload', jsonb_build_object('id', id, 'title', title, 'body', 'Sunrise over the river.',
      'lat', 38.7, 'lng', -9.1, 'place_name', 'Lisbon', 'occurred_at', '2027-05-01T06:30:00Z',
      'tags', '["sunrise"]'::jsonb, 'destination_id', null) || extra))) -> 0
$$;
create function tests.visit(id uuid, dest uuid) returns jsonb language sql as $$
  select public.sync_push_destination_visits(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', id, 'base_updated_at', null,
    'payload', jsonb_build_object('id', id, 'destination_id', dest,
      'arrived_at', '2027-05-01T09:00:00Z', 'left_at', null, 'notes', 'First time here')))) -> 0
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');
insert into public.destinations (id, owner_id, name, location, status) values
  ('00000000-0000-7000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-000000000001', 'Lisbon',
   extensions.st_setsrid(extensions.st_makepoint(-9.14, 38.72), 4326)::extensions.geography, 'planned'),
  ('00000000-0000-7000-8000-0000000000b1', 'bbbbbbbb-0000-4000-8000-000000000002', 'Kyoto',
   extensions.st_setsrid(extensions.st_makepoint(135.77, 35.01), 4326)::extensions.geography, 'wishlist');

select hasnt_column('public', 'moments', 'visibility', 'moments have no visibility column (ADR 0006)');
select hasnt_column('public', 'moments', 'audience', 'moments have no audience column (ADR 0006)');

-- A writes ------------------------------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table m1 as select tests.moment('00000000-0000-7000-8000-00000000a001', 'Morning') as j;
grant all on m1 to authenticated;
select is((select j ->> 'status' from m1), 'ok', 'A saves a Moment');
select is((select (j -> 'row' ->> 'lat')::float8 from m1), 38.7::float8, 'its location round-trips');
select is((select j -> 'row' -> 'tags' from m1), '["sunrise"]'::jsonb, 'its tags round-trip');

select is((tests.moment('00000000-0000-7000-8000-00000000a001', 'Morning')) ->> 'status', 'ok',
  'a retried upload with no base is accepted when identical');

select is((tests.moment('00000000-0000-7000-8000-00000000a002', null, null, '{"body": "  "}')) ->> 'status',
  'rejected', 'a Moment needs a title or some text');

select is((tests.moment('00000000-0000-7000-8000-00000000a003', 'Linked', null,
  '{"destination_id": "00000000-0000-7000-8000-0000000000a1"}')) ->> 'status', 'ok',
  'a Moment can link to one of A''s places');
select is((tests.moment('00000000-0000-7000-8000-00000000a004', 'Sneaky', null,
  '{"destination_id": "00000000-0000-7000-8000-0000000000b1"}')) ->> 'status', 'rejected',
  'a Moment cannot link to B''s place');

select is((tests.visit('00000000-0000-7000-8000-0000000a0001', '00000000-0000-7000-8000-0000000000a1')) ->> 'status',
  'ok', 'A records a visit to their place');
select is((tests.visit('00000000-0000-7000-8000-0000000a0002', '00000000-0000-7000-8000-0000000000b1')) ->> 'status',
  'rejected', 'A cannot record a visit to B''s place');

-- Conflict: editing from a stale base keeps the server version.
select is((tests.moment('00000000-0000-7000-8000-00000000a001', 'Edited', '2000-01-01T00:00:00Z')) ->> 'status',
  'conflict', 'an edit based on an old version is a conflict');

-- Delete leaves a tombstone that other devices pull.
select is((public.sync_push_moments(jsonb_build_array(jsonb_build_object('op', 'delete',
  'id', '00000000-0000-7000-8000-00000000a003',
  'base_updated_at', (select updated_at from public.moments where id = '00000000-0000-7000-8000-00000000a003'),
  'payload', '{}'::jsonb))) -> 0) ->> 'status', 'ok', 'A deletes a Moment');
select ok((select bool_or(r ->> 'deleted_at' is not null) from jsonb_array_elements(public.sync_pull_moments()) r),
  'the deletion is pulled as a tombstone');
select is(jsonb_array_length(public.sync_pull_destination_visits()), 1, 'A pulls their visit');

select is(jsonb_array_length(public.export_my_data() -> 'moments'), 1, 'the export has A''s live Moment');
select is(jsonb_array_length(public.export_my_data() -> 'visits'), 1, 'the export has A''s visit');

-- B sees nothing of A's ---------------------------------------------------------------------
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.moments), 0, 'B cannot read A''s Moments');
select is((select count(*)::int from public.destination_visits), 0, 'B cannot read A''s visits');
select is(jsonb_array_length(public.sync_pull_moments()), 0, 'B pulls none of A''s Moments');
select is((tests.moment('00000000-0000-7000-8000-00000000a001', 'Hijack')) ->> 'status', 'rejected',
  'B cannot overwrite A''s Moment by reusing its id');
select is(jsonb_array_length(public.export_my_data() -> 'moments'), 0, 'B''s export has none of A''s Moments');
create temp table b_upd as select 1 as n from (select 1) x where false;
grant all on b_upd to authenticated;
with u as (update public.moments set title = 'x' returning 1) insert into b_upd select 1 from u;
select is((select count(*)::int from b_upd), 0, 'B''s update reaches none of A''s Moments');
select throws_ok($$ update public.moments set owner_id = auth.uid() $$, '42501', null,
  'nobody can change who owns a Moment');

-- Account deletion removes everything ------------------------------------------------------
reset role;
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is((select count(*)::int from public.moments where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'A''s Moments go with the account');
select is((select count(*)::int from public.destination_visits where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'A''s visits go with the account');

select * from finish();
rollback;
