-- Notifications (PRIVACY_MODEL §6 item 8, T8): written only by triggers, read only by their
-- recipient, never containing coordinates, never from someone blocked.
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
  ('cccccccc-0000-4000-8000-000000000003', 'c@test.local');

-- B asks A; A is told.
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select public.send_friend_request('aaaaaaaa-0000-4000-8000-000000000001');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(public.unread_notifications(), 1, 'A has one unread notification');
select is(public.my_notifications() -> 0 ->> 'type', 'friend_request', 'a friend request');
select is(public.my_notifications() -> 0 -> 'actor' ->> 'id', 'bbbbbbbb-0000-4000-8000-000000000002', 'from B');
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select is(jsonb_array_length(public.my_notifications()), 0, 'C sees none of it');
select is((select count(*)::int from public.notifications), 0, 'not even directly');

-- A accepts; B is told, and A's request notification is gone.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select public.respond_friend_request('bbbbbbbb-0000-4000-8000-000000000002', true);
select is(jsonb_array_length(public.my_notifications()), 0, 'the answered request is cleared');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.my_notifications() -> 0 ->> 'type', 'friend_accepted', 'B is told A accepted');

-- Reactions and replies on A's Story.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table st as select public.post_story('Sunrise', null, 'all_friends') as j;
grant all on st to authenticated;
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select public.react_to_story((select (j ->> 'id')::uuid from st), '🙌');
select public.reply_to_story((select (j ->> 'id')::uuid from st), 'Worth the early start');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(public.unread_notifications(), 2, 'A is told of the reaction and the reply');
select is((select n ->> 'type' from jsonb_array_elements(public.my_notifications()) n
           where n ->> 'type' = 'story_reply'), 'story_reply', 'including the reply');
select public.mark_notifications_read();
select is(public.unread_notifications(), 0, 'marking read clears the count');

-- No coordinates, ever.
reset role;
select throws_ok($$ insert into public.notifications (recipient_id, type, payload)
  values ('aaaaaaaa-0000-4000-8000-000000000001', 'story_reply', '{"lat": 38.7, "lng": -9.1}') $$,
  '23514', null, 'a payload with coordinates is refused');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select throws_ok($$ insert into public.notifications (recipient_id, type)
  values ('aaaaaaaa-0000-4000-8000-000000000001', 'friend_request') $$,
  '42501', null, 'nobody writes notifications directly');

-- A block hides the blocked person's notifications.
insert into public.blocks (blocker_id, blocked_id) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002');
select is(jsonb_array_length(public.my_notifications()), 0, 'after A blocks B, nothing from B shows');
reset role;
select ok((select count(*) from cron.job where jobname = 'wandering-purge-notifications') = 1, 'kept 90 days');

select * from finish();
rollback;
