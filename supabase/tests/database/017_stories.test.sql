-- Stories (PRIVACY_MODEL §6 items 4–6): B sees A's Story only in its audience and before it ends;
-- C (stranger) and D (blocked) never do; photos follow the same rule in storage; source_moment_id is
-- never returned; reactions and replies stay between sender and author; ended Stories are removed.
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
create function tests.feed() returns integer language sql as $$ select jsonb_array_length(public.story_feed()) $$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local'),
  ('cccccccc-0000-4000-8000-000000000003', 'c@test.local'),
  ('dddddddd-0000-4000-8000-000000000004', 'd@test.local'),
  ('eeeeeeee-0000-4000-8000-000000000005', 'e@test.local');
insert into public.friendships (user_low, user_high, requested_by, status, accepted_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'accepted', now()),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000001', 'accepted', now()),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000005', 'aaaaaaaa-0000-4000-8000-000000000001', 'accepted', now());

-- A posts to all friends; D is then blocked.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table st as select public.post_story('Sunset over the Tagus', 'Lisbon', 'all_friends') as j;
grant all on st to authenticated;
select ok((select j ->> 'id' from st) is not null, 'A posts a Story to all friends');
select ok((select (j ->> 'expires_at')::timestamptz from st) between now() + interval '23 hours' and now() + interval '25 hours',
  'it ends after 24 hours by default');
select throws_ok($$ select public.post_story('Too long', null, 'all_friends', '{}', '{}', 24 * 30) $$,
  '22023', null, 'a Story can''t last a month');
select throws_ok($$ select public.post_story('   ', null, 'all_friends') $$, '23514', null, 'an empty Story is refused');
select throws_ok($$ insert into public.social_stories (author_id, body, audience, expires_at)
  values ('aaaaaaaa-0000-4000-8000-000000000001', 'x', 'all_friends', now() + interval '1 day') $$,
  '42501', null, 'Stories can''t be written directly');
reset role;
update public.social_stories set source_moment_id = gen_random_uuid();
insert into public.blocks (blocker_id, blocked_id) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000004');

select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(tests.feed(), 1, 'friend B sees it');
select ok(not (public.story_feed() -> 0 ? 'source_moment_id'), 'without source_moment_id');
select ok(not (public.story_feed()::text ~ 'source_moment'), 'anywhere');
select is((select count(*)::int from public.social_stories), 0, 'B can''t read the table directly');
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select is(tests.feed(), 0, 'stranger C sees nothing');
select tests.login_as('dddddddd-0000-4000-8000-000000000004');
select is(tests.feed(), 0, 'blocked D sees nothing');

-- Chosen friends.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table st2 as select public.post_story('Just for Bea', null, 'individuals',
  array['bbbbbbbb-0000-4000-8000-000000000002']::uuid[]) as j;
grant all on st2 to authenticated;
select tests.login_as('eeeeeeee-0000-4000-8000-000000000005');
select is(tests.feed(), 1, 'E (friend, not chosen) sees only the all-friends Story');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(tests.feed(), 2, 'B sees both');

-- Reactions and replies, private between sender and author.
select public.react_to_story((select (j ->> 'id')::uuid from st), '🧭');
select public.reply_to_story((select (j ->> 'id')::uuid from st), 'Gorgeous light!');
select throws_ok($$ select public.react_to_story((select (j ->> 'id')::uuid from st), '💩') $$,
  '23514', null, 'reactions come from the set');
select tests.login_as('eeeeeeee-0000-4000-8000-000000000005');
select is(jsonb_array_length(public.story_activity((select (j ->> 'id')::uuid from st)) -> 'replies'), 0,
  'E can''t see B''s reply');
select is((select count(*)::int from public.story_replies), 0, 'not even directly');
select throws_ok($$ select public.reply_to_story((select (j ->> 'id')::uuid from st2), 'hi') $$,
  '42501', null, 'E can''t reply to a Story E can''t see');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(public.story_activity((select (j ->> 'id')::uuid from st)) -> 'replies' -> 0 ->> 'body', 'Gorgeous light!',
  'A, the author, sees the reply');
select is((select (x ->> 'reactions')::int from jsonb_array_elements(public.story_feed()) x
           where x ->> 'id' = (select j ->> 'id' from st)), 1, 'and counts the reaction');
select throws_ok($$ select public.react_to_story((select (j ->> 'id')::uuid from st), '❤️') $$,
  '42501', null, 'A can''t react to A''s own Story');

-- Photos: only the author uploads; viewers fetch only while they may see the Story.
create temp table ph as select public.post_story(null, 'Belém', 'individuals',
  array['bbbbbbbb-0000-4000-8000-000000000002']::uuid[], '{}', 24, true) as j;
grant all on ph to authenticated;
select is((select j ->> 'photo_path' from ph), 'aaaaaaaa-0000-4000-8000-000000000001/' || (select j ->> 'id' from ph) || '.jpg',
  'a photo Story gets its file path');
select throws_ok($$ select public.story_photo_ready((select (j ->> 'id')::uuid from ph)) $$, 'P0001', null,
  'it isn''t ready until uploaded');
select lives_ok($$ insert into storage.objects (bucket_id, name, owner) values ('story-media',
  (select j ->> 'photo_path' from ph), 'aaaaaaaa-0000-4000-8000-000000000001') $$, 'A uploads the photo');
select lives_ok($$ select public.story_photo_ready((select (j ->> 'id')::uuid from ph)) $$, 'and marks it ready');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) values ('story-media',
  'aaaaaaaa-0000-4000-8000-000000000001/' || gen_random_uuid() || '.jpg', 'aaaaaaaa-0000-4000-8000-000000000001') $$,
  '42501', null, 'a file for no Story is refused');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from storage.objects where bucket_id = 'story-media'), 1, 'B, in the audience, can fetch it');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) values ('story-media',
  (select j ->> 'photo_path' from ph), 'bbbbbbbb-0000-4000-8000-000000000002') $$,
  '42501', null, 'B can''t upload into A''s Story');
select tests.login_as('eeeeeeee-0000-4000-8000-000000000005');
select is((select count(*)::int from storage.objects where bucket_id = 'story-media'), 0, 'E, not chosen, can''t');

-- Ending: deleted or expired Stories vanish for viewers at once.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select public.delete_story((select (j ->> 'id')::uuid from st2));
reset role;
update public.social_stories set created_at = now() - interval '2 days', expires_at = now() - interval '1 hour'
where id = (select (j ->> 'id')::uuid from ph);
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(tests.feed(), 1, 'B no longer sees the deleted or the ended Story');
select is((select count(*)::int from storage.objects where bucket_id = 'story-media'), 0, 'nor its photo');
reset role;
select is(jsonb_array_length(public.media_cleanup_work() -> 'stories'), 1, 'the ended Story''s photo is queued for removal');
select is(private.purge_ended_stories(), 0, 'rows stay until 24 hours after the end');
update public.social_stories set deleted_at = now() - interval '2 days' where id = (select (j ->> 'id')::uuid from st2);
select is(private.purge_ended_stories(), 1, 'then they''re deleted');
select ok((select count(*) from cron.job where jobname = 'wandering-purge-stories') = 1, 'hourly');

-- Export.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(jsonb_array_length(public.export_my_data() -> 'stories') >= 2, 'A''s export has A''s Stories');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(jsonb_array_length(public.export_my_data() -> 'story_replies_sent'), 1, 'B''s export has B''s reply');
select is(jsonb_array_length(public.export_my_data() -> 'stories'), 0, 'and none of A''s Stories');

select * from finish();
rollback;
