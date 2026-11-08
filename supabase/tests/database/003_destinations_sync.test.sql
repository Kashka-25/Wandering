-- Destinations + sync RPCs: owner-only privacy, conflict detection, idempotent retry, tombstones, paging.
-- Users: A (owner), B (another signed-in user, even a friend, must see nothing).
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
grant execute on function tests.login_as(uuid) to authenticated;

-- Push one item and return its result object.
create function tests.push1(op text, id uuid, base text, payload jsonb) returns jsonb language sql as $$
  select public.sync_push_destinations(jsonb_build_array(jsonb_build_object(
    'op', op, 'id', id, 'base_updated_at', base, 'payload', payload))) -> 0
$$;
create function tests.lisbon(id uuid, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'name', 'Lisbon', 'lat', 38.7223, 'lng', -9.1393,
    'place_ref', null, 'description', null, 'intention', 'See the sunrise', 'notes', null,
    'status', 'wishlist', 'tags', '["city"]'::jsonb, 'est_start', null, 'est_end', null) || extra
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');

-- The lifecycle function allows exactly the 18 transitions in packages/domain (also checked by Vitest).
select is(
  (select count(*)::int from unnest(enum_range(null::public.destination_status)) f,
                            unnest(enum_range(null::public.destination_status)) t
   where private.destination_transition_allowed(f, t)),
  18, 'exactly 18 allowed status transitions');

-- A creates offline, then syncs -----------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table r on commit drop as
  select tests.push1('upsert', '01900000-0000-7000-8000-000000000001', null,
                     tests.lisbon('01900000-0000-7000-8000-000000000001')) as res;
grant select on r to authenticated;

select is((select res ->> 'status' from r), 'ok', 'A uploads a new destination');
select is((select (res -> 'row' ->> 'lat')::float8 from r), 38.7223::float8, 'coordinates round-trip exactly');
select is((select res -> 'row' -> 'tags' from r), '["city"]'::jsonb, 'tags round-trip');
select is((select owner_id from public.destinations), 'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
  'owner is taken from the session, not the payload');

select is(tests.push1('upsert', '01900000-0000-7000-8000-000000000001', null,
                      tests.lisbon('01900000-0000-7000-8000-000000000001')) ->> 'status',
  'ok', 'retrying an already-applied upload (lost reply) succeeds');

select is(tests.push1('upsert', '01900000-0000-7000-8000-000000000001', (select res -> 'row' ->> 'updated_at' from r),
                      tests.lisbon('01900000-0000-7000-8000-000000000001', '{"notes":"Tram 28"}')) ->> 'status',
  'ok', 'an edit against the current version is applied');
select is((select notes from public.destinations), 'Tram 28', 'the edit is stored');

select is(tests.push1('upsert', '01900000-0000-7000-8000-000000000001', '2000-01-01T00:00:00Z',
                      tests.lisbon('01900000-0000-7000-8000-000000000001', '{"notes":"stale"}')) ->> 'status',
  'conflict', 'an edit against an old version is reported as a conflict');
select is((select notes from public.destinations), 'Tram 28', 'a conflicting edit changes nothing');

select is(tests.push1('upsert', '01900000-0000-7000-8000-000000000002', null,
                      tests.lisbon('01900000-0000-7000-8000-000000000003')) ->> 'status',
  'rejected', 'a payload whose id differs from the item id is rejected');

-- Lifecycle enforced on the server too.
select is(tests.push1('upsert', '01900000-0000-7000-8000-000000000001', (select updated_at::text from public.destinations),
                      tests.lisbon('01900000-0000-7000-8000-000000000001', '{"notes":"Tram 28","status":"in_progress"}')) ->> 'status',
  'ok', 'wishlist → in progress is allowed');
select matches(tests.push1('upsert', '01900000-0000-7000-8000-000000000001', (select updated_at::text from public.destinations),
                      tests.lisbon('01900000-0000-7000-8000-000000000001', '{"notes":"Tram 28","status":"wishlist"}')) ->> 'reason',
  'Cannot move a destination', 'in progress → wishlist is rejected by the server');

-- B, another signed-in user, tries everything -----------------------------------------
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is_empty($$ select * from public.destinations $$, 'B cannot read A''s destinations');
select is(public.sync_pull_destinations(), '[]'::jsonb, 'B''s pull returns nothing of A''s');
select is(tests.push1('upsert', '01900000-0000-7000-8000-000000000001', null,
                      tests.lisbon('01900000-0000-7000-8000-000000000001', '{"name":"Hijacked"}')),
  jsonb_build_object('id', '01900000-0000-7000-8000-000000000001', 'status', 'rejected', 'reason', 'This id is already in use.'),
  'B cannot overwrite A''s row by reusing its id, and learns nothing about it');
select is(tests.push1('delete', '01900000-0000-7000-8000-000000000001', null, '{}') -> 'row', 'null'::jsonb,
  'B''s delete of A''s id finds nothing');
select throws_ok($$ insert into public.destinations (id, owner_id, name, location)
                    values (gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-000000000001', 'Planted',
                            'SRID=4326;POINT(0 0)'::extensions.geography) $$,
  '42501', null, 'B cannot insert a row owned by A');
update public.destinations set name = 'Hijacked' where id = '01900000-0000-7000-8000-000000000001';
select throws_ok($$ delete from public.destinations $$, '42501', null, 'rows cannot be hard-deleted by clients');

reset role;
select is((select name from public.destinations where id = '01900000-0000-7000-8000-000000000001'), 'Lisbon',
  'nothing B did changed A''s row');
select is((select deleted_at from public.destinations where id = '01900000-0000-7000-8000-000000000001'), null,
  'nothing B did deleted A''s row');

-- Deletion, tombstones and paging -------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(tests.push1('delete', '01900000-0000-7000-8000-000000000001', '2000-01-01T00:00:00Z', '{}') ->> 'status',
  'conflict', 'a delete against an old version is a conflict');
select is(tests.push1('delete', '01900000-0000-7000-8000-000000000001', (select updated_at::text from public.destinations), '{}') ->> 'status',
  'ok', 'A deletes against the current version');
select isnt((select deleted_at from public.destinations), null, 'deletion leaves a tombstone for other devices');
select is(jsonb_array_length(public.sync_pull_destinations()), 1, 'pull includes the tombstone');
select is(tests.push1('delete', '01900000-0000-7000-8000-000000000001', null, '{}') ->> 'status',
  'ok', 'deleting again is harmless');

select is(jsonb_array_length(public.sync_push_destinations(jsonb_build_array(
  jsonb_build_object('op','upsert','id','01900000-0000-7000-8000-00000000000a','base_updated_at',null,'payload',tests.lisbon('01900000-0000-7000-8000-00000000000a')),
  jsonb_build_object('op','upsert','id','01900000-0000-7000-8000-00000000000b','base_updated_at',null,'payload',tests.lisbon('01900000-0000-7000-8000-00000000000b')),
  jsonb_build_object('op','upsert','id','01900000-0000-7000-8000-00000000000c','base_updated_at',null,'payload',tests.lisbon('01900000-0000-7000-8000-00000000000c'))
))), 3, 'a batch returns one result per item');

create temp table page1 on commit drop as select public.sync_pull_destinations(null, null, 2) as rows;
grant select on page1 to authenticated;
select is((select jsonb_array_length(rows) from page1), 2, 'first page honours max_rows');
select is(jsonb_array_length(public.sync_pull_destinations(
            (select (rows -> 1 ->> 'updated_at')::timestamptz from page1),
            (select (rows -> 1 ->> 'id')::uuid from page1), 2)),
  2, 'the next page continues after the (updated_at, id) cursor, even when timestamps tie');

select throws_ok($$ select public.sync_push_destinations((select jsonb_agg(x) from generate_series(1, 501) x)) $$,
  '22023', null, 'oversized batches are refused');

reset role;
set local role anon;
select throws_ok($$ select public.sync_pull_destinations() $$, '42501', null, 'anon cannot pull');
select throws_ok($$ select public.sync_push_destinations('[]') $$, '42501', null, 'anon cannot push');
reset role;

select * from finish();
rollback;
