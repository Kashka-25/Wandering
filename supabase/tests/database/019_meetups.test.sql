-- Meeting up (PRIVACY_MODEL §6 item 7, T4, T8): the status message follows the sharing audience;
-- "Ask to meet" goes only to friends and carries no position; nearby friends needs both people to
-- opt in, returns only rough distances, and is rate-limited.
-- Users: A (shares), B (friend), C (stranger), E (friend, not nearby-enabled).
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
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local'),
  ('cccccccc-0000-4000-8000-000000000003', 'c@test.local'),
  ('eeeeeeee-0000-4000-8000-000000000005', 'e@test.local');
insert into public.friendships (user_low, user_high, requested_by, status, accepted_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'accepted', now()),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000001', 'accepted', now()),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'eeeeeeee-0000-4000-8000-000000000005', 'bbbbbbbb-0000-4000-8000-000000000002', 'accepted', now());

-- A shares with all friends, at the Praça do Comércio, with a status.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$ select public.set_sharing_status('Coffee?') $$, 'P0001', null, 'no status without sharing');
select public.start_sharing('all_friends', '1h');
select public.update_live_location(38.7075, -9.1364, 8);
select is(public.set_sharing_status('At the river till 5') ->> 'status_text', 'At the river till 5', 'A sets a status');
select throws_ok($$ select public.set_sharing_status(repeat('x', 81)) $$, '22023', null, 'statuses are short');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.get_friend_locations() -> 0 ->> 'status_text', 'At the river till 5', 'friend B sees the status');
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select is(jsonb_array_length(public.get_friend_locations()), 0, 'stranger C sees neither position nor status');

-- Ask to meet: friends only, no position attached.
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select lives_ok($$ select public.ask_to_meet('aaaaaaaa-0000-4000-8000-000000000001', 'Coffee at the kiosk?') $$, 'B asks A to meet');
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select throws_ok($$ select public.ask_to_meet('aaaaaaaa-0000-4000-8000-000000000001') $$, '42501', null,
  'a stranger can''t ask');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is((select n ->> 'type' from jsonb_array_elements(public.my_notifications()) n where n ->> 'type' = 'meet_request'),
  'meet_request', 'A is told');
select ok(not ((select n -> 'payload' from jsonb_array_elements(public.my_notifications()) n
                where n ->> 'type' = 'meet_request') ?| array['lat', 'lng', 'location']), 'with no position in it');
select lives_ok($$ select public.answer_meet('bbbbbbbb-0000-4000-8000-000000000002', 'on_my_way') $$, 'A answers: on my way');
select throws_ok($$ select public.answer_meet('eeeeeeee-0000-4000-8000-000000000005', 'on_my_way') $$, 'P0001', null,
  'only an invitation can be answered');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select n -> 'payload' ->> 'answer' from jsonb_array_elements(public.my_notifications()) n
           where n ->> 'type' = 'meet_reply'), 'on_my_way', 'B hears A is on the way');

-- Nearby friends: both must opt in; distances are rough; the caller's point isn't stored.
select is(public.nearby_friends(38.7101, -9.1366), '[]'::jsonb, 'with nearby off, B finds no one');
reset role;
update public.user_settings set nearby_discovery_enabled = true
where user_id in ('bbbbbbbb-0000-4000-8000-000000000002');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.nearby_friends(38.7101, -9.1366), '[]'::jsonb, 'A hasn''t opted in, so A isn''t shown');
reset role;
update public.user_settings set nearby_discovery_enabled = true
where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.nearby_friends(38.7101, -9.1366) -> 0 ->> 'distance', 'under 500 m', 'now B sees A is under 500 m away');
select ok(not (public.nearby_friends(38.7101, -9.1366) -> 0 ? 'lat'), 'with no coordinates');
select is(jsonb_array_length(public.nearby_friends(41.1579, -8.6291)), 0, 'and nobody from Porto, outside the radius');
reset role;
select is((select count(*)::int from public.live_locations where owner_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 0,
  'B''s own point was never stored');
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
reset role;
update public.user_settings set nearby_discovery_enabled = true where user_id = 'cccccccc-0000-4000-8000-000000000003';
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select is(public.nearby_friends(38.7101, -9.1366), '[]'::jsonb, 'stranger C, opted in, still finds no one');
-- Rate limit (T4): 30 an hour.
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select throws_ok($$ select public.nearby_friends(38.7101, -9.1366) from generate_series(1, 40) $$, 'P0001', null,
  'nearby friends is rate-limited');

-- The status ends with the session.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select public.stop_sharing();
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(jsonb_array_length(public.get_friend_locations()), 0, 'stopped: no position, no status');

select * from finish();
rollback;
