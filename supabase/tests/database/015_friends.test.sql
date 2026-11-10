-- Friends (Phase 4a): finding people never crosses a block, the friends list shows requests both
-- ways, groups are owner-only and need a friendship, unfriending or blocking ends memberships,
-- reports are private to the reporter. Users: A, B (friend of A), C (stranger), D (blocks A).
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

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local', '{"handle": "ada_walks", "display_name": "Ada"}'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local', '{"handle": "bea_sails", "display_name": "Bea Lindqvist"}'),
  ('cccccccc-0000-4000-8000-000000000003', 'c@test.local', '{"handle": "cal_rides", "display_name": "Cal"}'),
  ('dddddddd-0000-4000-8000-000000000004', 'd@test.local', '{"handle": "dee_hikes", "display_name": "Dee"}');
insert into public.friendships (user_low, user_high, requested_by, status, accepted_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002',
   'bbbbbbbb-0000-4000-8000-000000000002', 'accepted', now());
insert into public.blocks (blocker_id, blocked_id) values
  ('dddddddd-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000001');

-- Finding people ---------------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(jsonb_array_length(public.find_people('bea')), 1, 'A finds Bea by handle');
select is(public.find_people('lindq') -> 0 ->> 'relation', 'friends', 'by name, showing they are friends');
select is(public.find_people('@cal') -> 0 ->> 'handle', 'cal_rides', 'a leading @ is fine');
select is(jsonb_array_length(public.find_people('dee')), 0, 'someone who blocked A is never found');
select is(jsonb_array_length(public.find_people('ada')), 0, 'you never find yourself');
select is(jsonb_array_length(public.find_people('a')), 0, 'one letter finds nothing');
select is(jsonb_array_length(public.find_people('%')), 0, 'wildcards are not searches');
select is(public.person('dddddddd-0000-4000-8000-000000000004'), null, 'a blocker''s profile card is hidden');
select ok(not (public.find_people('bea') -> 0 ? 'email'), 'no email or private detail is returned');
select throws_ok($$ select public.search_people('bea') $$, '42501', null,
  'the unlimited search is not callable directly');

-- The friends list ------------------------------------------------------------------
select public.send_friend_request('cccccccc-0000-4000-8000-000000000003');
select is(jsonb_array_length(public.my_friends() -> 'friends'), 1, 'A has one friend');
select is(public.my_friends() -> 'outgoing' -> 0 ->> 'handle', 'cal_rides', 'and one request out');
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select is(public.my_friends() -> 'incoming' -> 0 ->> 'handle', 'ada_walks', 'C sees A''s request');
select is(public.find_people('ada') -> 0 ->> 'relation', 'incoming', 'and the search says so');

-- Groups ---------------------------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.friend_groups (id, name, color) values
  ('00000000-0000-7000-8000-00000000a001', 'Sailing crew', '#2F6F73');
insert into public.friend_group_members (group_id, member_id) values
  ('00000000-0000-7000-8000-00000000a001', 'bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.friend_group_members), 1, 'A adds friend B to a group');
select throws_ok($$ insert into public.friend_group_members (group_id, member_id) values
  ('00000000-0000-7000-8000-00000000a001', 'cccccccc-0000-4000-8000-000000000003') $$,
  '42501', null, 'someone who isn''t a friend can''t be added');

select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.friend_groups), 0, 'B can''t see A''s groups');
select is((select count(*)::int from public.friend_group_members), 0, 'nor that they are in one');
select throws_ok($$ insert into public.friend_group_members (group_id, member_id, owner_id) values
  ('00000000-0000-7000-8000-00000000a001', 'bbbbbbbb-0000-4000-8000-000000000002',
   'aaaaaaaa-0000-4000-8000-000000000001') $$,
  '42501', null, 'B can''t write into A''s group');

-- Unfriending ends membership.
select public.remove_friend('aaaaaaaa-0000-4000-8000-000000000001');
reset role;
select is((select count(*)::int from public.friend_group_members
           where group_id = '00000000-0000-7000-8000-00000000a001'), 0, 'unfriending removes B from A''s group');

-- Blocking ends membership too.
insert into public.friendships (user_low, user_high, requested_by, status, accepted_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002',
   'bbbbbbbb-0000-4000-8000-000000000002', 'accepted', now());
insert into public.friend_group_members (group_id, member_id, owner_id) values
  ('00000000-0000-7000-8000-00000000a001', 'bbbbbbbb-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
insert into public.blocks (blocker_id, blocked_id) values
  ('bbbbbbbb-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001');
reset role;
select is((select count(*)::int from public.friend_group_members), 0, 'a block removes the membership');
select is((select count(*)::int from public.friendships
           where user_low = 'aaaaaaaa-0000-4000-8000-000000000001'
             and user_high = 'bbbbbbbb-0000-4000-8000-000000000002'), 0, 'and the friendship');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.my_blocks() -> 0 ->> 'handle', 'ada_walks', 'B sees who B blocked');

-- Reports -----------------------------------------------------------------------
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select ok(public.report_person('aaaaaaaa-0000-4000-8000-000000000001', 'spam', 'Sends requests to everyone') is not null,
  'C reports A');
select is((select count(*)::int from public.reports), 1, 'C sees their own report');
select throws_ok($$ select public.report_person('cccccccc-0000-4000-8000-000000000003', 'spam') $$,
  'P0001', null, 'you can''t report yourself');
select throws_ok($$ select public.report_person('aaaaaaaa-0000-4000-8000-000000000001', 'because') $$,
  '23514', null, 'reasons come from the list');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is((select count(*)::int from public.reports), 0, 'A never sees reports about A');
select is(jsonb_array_length(public.export_my_data() -> 'friend_groups'), 1, 'A''s export has A''s group');

select * from finish();
rollback;
