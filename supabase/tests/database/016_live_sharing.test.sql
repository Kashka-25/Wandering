-- Live location sharing (PRIVACY_MODEL §6 items 2, 3, 9): B sees A's position only while every
-- condition holds; stopping, expiry, leaving the audience, unfriending and blocking all end it at
-- once; approximate positions are snapped before storage; there is never any history.
-- Users: A (shares), B (friend), C (stranger), E (friend, not in the chosen audience).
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
create function tests.sees() returns integer language sql as $$
  select jsonb_array_length(public.get_friend_locations());
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local'),
  ('cccccccc-0000-4000-8000-000000000003', 'c@test.local'),
  ('eeeeeeee-0000-4000-8000-000000000005', 'e@test.local');
insert into public.friendships (user_low, user_high, requested_by, status, accepted_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002',
   'aaaaaaaa-0000-4000-8000-000000000001', 'accepted', now()),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000005',
   'aaaaaaaa-0000-4000-8000-000000000001', 'accepted', now());

-- No session: nothing to see, and nothing can be stored.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(public.update_live_location(38.7101, -9.1366, 8), false, 'without a session, A''s position isn''t stored');
select is((select count(*)::int from public.live_locations), 0, 'nothing kept');
select throws_ok($$ insert into public.live_locations (owner_id, session_id, location, recorded_at)
  values ('aaaaaaaa-0000-4000-8000-000000000001', gen_random_uuid(), 'SRID=4326;POINT(0 0)', now()) $$,
  '42501', null, 'positions can''t be written directly');

-- All friends, precise, one hour.
select ok(public.start_sharing('all_friends', '1h') ->> 'id' is not null, 'A shares with all friends for an hour');
select is(public.update_live_location(38.71012, -9.13661, 8), true, 'A''s position is stored');
select public.update_live_location(38.71100, -9.13500, 8, now() - interval '5 minutes');
select is((select round(extensions.st_y(location::extensions.geometry)::numeric, 5) from public.live_locations), 38.71012,
  'an older fix never replaces a newer one');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(tests.sees(), 1, 'friend B sees A');
select is((public.get_friend_locations() -> 0 ->> 'lat')::numeric(8,5), 38.71012, 'precisely');
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select is(tests.sees(), 0, 'stranger C sees nothing');
select is((select count(*)::int from public.live_locations), 0, 'not even through the table');
select is((select count(*)::int from public.location_sharing_sessions), 0, 'and can''t see A''s sessions');

-- Only one current row: there is no history to reconstruct (T2).
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select public.update_live_location(38.7150, -9.1300, 8);
select is((select count(*)::int from public.live_locations), 1, 'one row per person, overwritten');

-- Chosen friends only.
select public.start_sharing('individuals', '15m', 'precise'::public.location_precision, array['bbbbbbbb-0000-4000-8000-000000000002']::uuid[]);
select public.update_live_location(38.7101, -9.1366, 8);
select tests.login_as('eeeeeeee-0000-4000-8000-000000000005');
select is(tests.sees(), 0, 'E, a friend not chosen, sees nothing');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(tests.sees(), 1, 'B, chosen, does');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$ select public.start_sharing('individuals', '1h', 'precise', array['cccccccc-0000-4000-8000-000000000003']::uuid[]) $$,
  '42501', null, 'A can''t share with a stranger');
select throws_ok($$ select public.start_sharing('all_friends', '3 weeks') $$, '22023', null, 'durations come from the list');

-- A group: leaving it ends access.
insert into public.friend_groups (id, name) values ('00000000-0000-7000-8000-00000000a001', 'Sailing crew');
insert into public.friend_group_members (group_id, member_id) values
  ('00000000-0000-7000-8000-00000000a001', 'bbbbbbbb-0000-4000-8000-000000000002');
select public.start_sharing('groups', '8h', 'precise', '{}', array['00000000-0000-7000-8000-00000000a001']::uuid[]);
select public.update_live_location(38.7101, -9.1366, 8);
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(tests.sees(), 1, 'B in the group sees A');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
delete from public.friend_group_members where member_id = 'bbbbbbbb-0000-4000-8000-000000000002';
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(tests.sees(), 0, 'removed from the group, B sees nothing at once');

-- Approximate: snapped before storage (T2).
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select public.start_sharing('all_friends', '1h', 'approximate');
select public.update_live_location(38.71234, -9.13678, 8);
select is((select extensions.st_astext(location::extensions.geometry) from public.live_locations),
  'POINT(-9.14 38.71)', 'an approximate position is snapped to about 1 km before it is stored');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.get_friend_locations() -> 0 ->> 'precision', 'approximate', 'and B is told it is approximate');
select ok((public.get_friend_locations() -> 0 ->> 'accuracy_m')::real >= 1000, 'with an honest accuracy');

-- Stopping deletes the position at once.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select public.stop_sharing();
select is((select count(*)::int from public.live_locations), 0, 'stopping deletes A''s position');
select is(public.my_sharing(), null, 'and A has no session');

-- Expiry hides it even before the job runs, and the job removes it.
select public.start_sharing('all_friends', '15m');
select public.update_live_location(38.7101, -9.1366, 8);
reset role;
update public.location_sharing_sessions set started_at = now() - interval '20 minutes',
  expires_at = now() - interval '5 minutes' where stopped_at is null;
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(tests.sees(), 0, 'an expired session shows nothing, even before cleanup');
reset role;
select is(private.expire_live_locations(), 1, 'the minute job deletes the expired position');
select ok((select count(*) from cron.job where jobname = 'wandering-expire-live-locations') = 1, 'and it runs every minute');

-- Unfriending and blocking end access at once.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select public.start_sharing('all_friends', 'until_stopped');
select public.update_live_location(38.7101, -9.1366, 8);
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(tests.sees(), 1, 'B sees A until something changes');
select public.remove_friend('aaaaaaaa-0000-4000-8000-000000000001');
select is(tests.sees(), 0, 'unfriended, B sees nothing');
select tests.login_as('eeeeeeee-0000-4000-8000-000000000005');
select is(tests.sees(), 1, 'E still does');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.blocks (blocker_id, blocked_id) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000005');
select tests.login_as('eeeeeeee-0000-4000-8000-000000000005');
select is(tests.sees(), 0, 'blocked, E sees nothing');

-- Export: when and with whom, never where.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(jsonb_array_length(public.export_my_data() -> 'location_sharing_sessions') >= 5, 'A''s export lists A''s sharing sessions');
select ok(not (public.export_my_data() -> 'location_sharing_sessions')::text ~ '38\.7', 'without any position');

select * from finish();
rollback;
