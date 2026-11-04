-- Social Graph: friend requests, visibility of the graph, blocking.
-- Users: A, B (become friends), C (stranger), D (friend of A, then blocked by A), E (accepts nobody).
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

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local'),
  ('cccccccc-0000-4000-8000-000000000003', 'c@test.local'),
  ('dddddddd-0000-4000-8000-000000000004', 'd@test.local'),
  ('eeeeeeee-0000-4000-8000-000000000005', 'e@test.local');
update public.user_settings set friend_requests_from = 'nobody' where user_id = 'eeeeeeee-0000-4000-8000-000000000005';

-- Requests ---------------------------------------------------------------------
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.send_friend_request('aaaaaaaa-0000-4000-8000-000000000001')::text, 'pending', 'B sends A a request');
select is(public.send_friend_request('aaaaaaaa-0000-4000-8000-000000000001')::text, 'pending', 'repeating it is a no-op');
select throws_ok($$ select public.respond_friend_request('aaaaaaaa-0000-4000-8000-000000000001', true) $$,
  'P0002', null, 'B cannot accept their own request');
select throws_ok($$ select public.send_friend_request('bbbbbbbb-0000-4000-8000-000000000002') $$,
  'P0001', null, 'cannot befriend yourself');
select throws_ok($$ select public.send_friend_request('eeeeeeee-0000-4000-8000-000000000005') $$,
  'P0001', 'Friend request could not be sent.', 'a "nobody" policy is respected, with a generic message');
select throws_ok($$ select public.send_friend_request('99999999-0000-4000-8000-000000000009') $$,
  'P0001', 'Friend request could not be sent.', 'an unknown user gives the same generic message');
select throws_ok($$ insert into public.friendships (user_low, user_high, requested_by, status, accepted_at)
                    values ('aaaaaaaa-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003',
                            'aaaaaaaa-0000-4000-8000-000000000001', 'accepted', now()) $$,
  '42501', null, 'friendships cannot be forged by direct insert');
select throws_ok($$ update public.friendships set status = 'accepted', accepted_at = now() $$,
  '42501', null, 'friendships cannot be accepted by direct update');
select is(private.are_friends('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002'),
  false, 'a pending request is not a friendship');

-- The stranger cannot see the graph.
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select is_empty($$ select * from public.friendships $$, 'C cannot see A and B''s pending request');

-- A accepts.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is((select count(*)::int from public.friendships where status = 'pending'), 1, 'A sees the incoming request');
select lives_ok($$ select public.respond_friend_request('bbbbbbbb-0000-4000-8000-000000000002', true) $$, 'A accepts B');
select is(private.are_friends('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002'),
  true, 'A and B are friends');

-- Mutual requests auto-accept: A asks D, then D asks A.
select is(public.send_friend_request('dddddddd-0000-4000-8000-000000000004')::text, 'pending', 'A asks D');
select tests.login_as('dddddddd-0000-4000-8000-000000000004');
select is(public.send_friend_request('aaaaaaaa-0000-4000-8000-000000000001')::text, 'accepted', 'D asking back accepts');

select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select is_empty($$ select * from public.friendships $$, 'C still cannot see anyone''s friendships');

-- Blocking ---------------------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.blocks (blocker_id, blocked_id) values ('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000004');
select throws_ok($$ insert into public.blocks (blocker_id, blocked_id)
                    values ('dddddddd-0000-4000-8000-000000000004', 'cccccccc-0000-4000-8000-000000000003') $$,
  '42501', null, 'A cannot create a block on someone else''s behalf');
select is(private.are_friends('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000004'),
  false, 'blocking ends the friendship');
select is_empty($$ select * from public.friendships where 'dddddddd-0000-4000-8000-000000000004' in (user_low, user_high) $$,
  'no friendship row remains after the block');
select is_empty($$ select * from public.profiles where id = 'dddddddd-0000-4000-8000-000000000004' $$,
  'A no longer sees D''s profile');

select tests.login_as('dddddddd-0000-4000-8000-000000000004');
select is_empty($$ select * from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  'blocked D cannot see A''s profile');
select is_empty($$ select * from public.blocks $$, 'D cannot see that they were blocked');
select throws_ok($$ select public.send_friend_request('aaaaaaaa-0000-4000-8000-000000000001') $$,
  'P0001', 'Friend request could not be sent.', 'blocked D cannot send A a request (generic message)');
delete from public.blocks where blocker_id = 'aaaaaaaa-0000-4000-8000-000000000001';  -- RLS: affects 0 rows

reset role;
select ok(private.is_blocked('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000004'),
  'D cannot lift A''s block');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$ select public.send_friend_request('dddddddd-0000-4000-8000-000000000004') $$,
  'P0001', null, 'the blocker cannot send requests either while the block stands');

-- Unfriending ------------------------------------------------------------------
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select lives_ok($$ select public.remove_friend('aaaaaaaa-0000-4000-8000-000000000001') $$, 'B unfriends A');
select is(private.are_friends('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002'),
  false, 'unfriending takes effect immediately');

-- Rate limiting ----------------------------------------------------------------
reset role;
insert into auth.users (id, email)
  select ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'bulk' || n || '@test.local'
  from generate_series(1, 31) n;
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
do $$
begin
  for n in 1..30 loop
    perform public.send_friend_request(('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid);
  end loop;
end $$;
select throws_ok($$ select public.send_friend_request('10000000-0000-4000-8000-000000000031') $$,
  'P0001', 'Too many friend requests. Please try again later.', 'friend requests are rate-limited (30/hour)');

-- Audit trail ------------------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(exists (select 1 from public.audit_events where event = 'user.blocked'), 'A sees their own block in the audit log');
select tests.login_as('dddddddd-0000-4000-8000-000000000004');
select is_empty($$ select * from public.audit_events where event = 'user.blocked' $$, 'D cannot see A''s audit log');

select * from finish();
rollback;
