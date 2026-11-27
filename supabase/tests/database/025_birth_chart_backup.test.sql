-- Celestial Atlas birth details backup: only the owner can read, write or delete it. A friend, another
-- user and anon can't see it or tell that it exists. Export includes it; deleting the account
-- removes it.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create schema tests;
grant usage on schema tests to authenticated, anon;
create function tests.login_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to authenticated, anon;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local'),
  ('cccccccc-0000-4000-8000-000000000003', 'c@test.local');
-- A and B are friends; C is a stranger.
insert into public.friendships (user_low, user_high, requested_by, status, accepted_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002',
   'aaaaaaaa-0000-4000-8000-000000000001', 'accepted', now());

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select lives_ok($$
  insert into public.birth_charts (birth_date, birth_time, time_accuracy, place_name, lat, lng, tz_name,
                                   utc_offset_seconds, utc_instant, engine_version)
  values ('1991-03-12', '07:42', 'exact', 'Edinburgh, Scotland', 55.9533, -3.1883, 'Europe/London',
          0, '1991-03-12T07:42:00Z', 'astronomy-engine, tz 2026f')
$$, 'A backs up their birth details');
select is((select place_name from public.birth_charts), 'Edinburgh, Scotland', 'A can read them back');
select lives_ok($$ update public.birth_charts set birth_time = '07:45', utc_instant = '1991-03-12T07:45:00Z' $$,
  'A can change them');
select is((public.export_my_data() -> 'birth_chart' ->> 'birth_time'), '07:45', 'they are in A''s export');
select ok(not (public.export_my_data() -> 'birth_chart') ? 'owner_id', 'the export leaves out the account id');

select throws_ok($$
  insert into public.birth_charts (owner_id, birth_date, time_accuracy, place_name, lat, lng, tz_name, engine_version)
  values ('cccccccc-0000-4000-8000-000000000003', '1990-01-01', 'unknown', 'Somewhere', 0, 0, 'UTC', 'x')
$$, '42501', null, 'A cannot write birth details for someone else');
select throws_ok($$
  update public.birth_charts set owner_id = 'cccccccc-0000-4000-8000-000000000003'
$$, '42501', null, 'A cannot hand their row to someone else');

-- The friend sees nothing, and can't change or delete A's row.
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.birth_charts), 0, 'a friend cannot see A''s birth details');
select is((public.export_my_data() -> 'birth_chart'), 'null'::jsonb, 'a friend''s export has none of A''s');
update public.birth_charts set place_name = 'Elsewhere';
delete from public.birth_charts;

-- A stranger sees nothing either.
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select is((select count(*)::int from public.birth_charts), 0, 'a stranger cannot see them');

-- Anon can't even read the table.
reset role;
set local role anon;
select throws_ok($$ select count(*) from public.birth_charts $$, '42501', null, 'anon has no access');
reset role;

select is((select place_name from public.birth_charts where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'Edinburgh, Scotland', 'the friend''s update and delete changed nothing');

-- Impossible combinations are refused.
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select throws_ok($$
  insert into public.birth_charts (birth_date, birth_time, time_accuracy, place_name, lat, lng, tz_name, engine_version)
  values ('1990-01-01', '10:00', 'unknown', 'Somewhere', 0, 0, 'UTC', 'x')
$$, '23514', null, 'an unknown time cannot carry a time');
select throws_ok($$
  insert into public.birth_charts (birth_date, time_accuracy, place_name, lat, lng, tz_name, engine_version)
  values ('1750-01-01', 'unknown', 'Somewhere', 0, 0, 'UTC', 'x')
$$, '23514', null, 'a date before 1800 is refused');

-- Switching backup off deletes the row for good.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
delete from public.birth_charts;
select is((select count(*)::int from public.birth_charts), 0, 'A can delete the backup');

-- Deleting an account removes its backup.
reset role;
insert into public.birth_charts (owner_id, birth_date, time_accuracy, place_name, lat, lng, tz_name, engine_version)
values ('cccccccc-0000-4000-8000-000000000003', '1990-01-01', 'unknown', 'Somewhere', 0, 0, 'UTC', 'x');
delete from auth.users where id = 'cccccccc-0000-4000-8000-000000000003';
select is((select count(*)::int from public.birth_charts), 0, 'deleting the account deletes the backup');

select * from finish();
rollback;
