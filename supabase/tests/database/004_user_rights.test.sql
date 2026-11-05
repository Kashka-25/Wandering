-- User rights: export contains every row A owns and nothing of B's; deletion has a grace
-- period, can be cancelled, hides the profile, and the purge removes every owned row.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create schema tests;
grant usage on schema tests to authenticated;
create function tests.login_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated', 'email', uid::text || '@test.local')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function tests.login_as(uuid) to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002@test.local');

-- A and B are friends, and each owns a destination.
insert into public.friendships (user_low, user_high, requested_by, status, accepted_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002',
   'aaaaaaaa-0000-4000-8000-000000000001', 'accepted', now());
insert into public.destinations (id, owner_id, name, location, status) values
  ('00000000-0000-7000-8000-00000000000a', 'aaaaaaaa-0000-4000-8000-000000000001', 'Lisbon',
   extensions.st_setsrid(extensions.st_makepoint(-9.1393, 38.7223), 4326)::extensions.geography, 'wishlist'),
  ('00000000-0000-7000-8000-00000000000b', 'bbbbbbbb-0000-4000-8000-000000000002', 'Kyoto',
   extensions.st_setsrid(extensions.st_makepoint(135.7681, 35.0116), 4326)::extensions.geography, 'planned');

-- Export -----------------------------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table ex as select public.export_my_data() as j;

select is((select j ->> 'format' from ex), 'wandering-export', 'export names its format');
select is((select (j ->> 'version')::int from ex), 1, 'export is version 1');
select is((select j -> 'account' ->> 'id' from ex), 'aaaaaaaa-0000-4000-8000-000000000001', 'export is for the caller');
select is((select j -> 'profile' ->> 'id' from ex), 'aaaaaaaa-0000-4000-8000-000000000001', 'profile is the caller''s own');
select is((select j -> 'settings' ->> 'tracking_mode' from ex), 'off', 'settings included');
select is((select jsonb_array_length(j -> 'destinations') from ex), 1, 'only the caller''s destinations');
select is((select j -> 'destinations' -> 0 ->> 'name' from ex), 'Lisbon', 'the caller''s destination is included');
select ok((select position('Kyoto' in j::text) = 0 from ex), 'nothing of B''s destination appears anywhere');
select is((select j -> 'friends' -> 0 ->> 'user_id' from ex), 'bbbbbbbb-0000-4000-8000-000000000002', 'friend listed by id');
select ok((select (j -> 'friends' -> 0) ? 'display_name' = false from ex), 'no friend profile data in the export');

select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select jsonb_array_length(public.export_my_data() -> 'destinations')), 1, 'B exports only B''s destination');

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select public.export_my_data() $$, '42501', null, 'signed-out callers cannot export');
reset role;

-- Deletion request ---------------------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table r1 as select public.request_account_deletion() as j;
grant select on r1 to authenticated;
select ok((select (j ->> 'scheduled_for')::timestamptz between now() + interval '7 days' - interval '1 minute'
                                                         and now() + interval '7 days' + interval '1 minute' from r1),
  'deletion is scheduled seven days out');
select is((select public.request_account_deletion() ->> 'scheduled_for'), (select j ->> 'scheduled_for' from r1),
  'asking again keeps the original date');
select is((select count(*)::int from public.account_deletion_requests), 1, 'A sees their one request');

select throws_ok(
  $$ insert into public.account_deletion_requests (owner_id, scheduled_for)
     values ('aaaaaaaa-0000-4000-8000-000000000001', now() + interval '1 day') $$,
  '42501', null, 'requests cannot be written directly (no shortening the grace period)');
select throws_ok(
  $$ update public.account_deletion_requests set scheduled_for = now() + interval '1 second' $$,
  '42501', null, 'requests cannot be edited directly');

select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.account_deletion_requests), 0, 'B cannot see A''s request');
select is((select count(*)::int from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'A''s profile is hidden from others during the grace period');
select ok(not public.cancel_account_deletion(), 'B cannot cancel A''s request (B has none)');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is((select count(*)::int from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1,
  'A can still see their own profile');
select ok(public.cancel_account_deletion(), 'A can cancel');
select ok(not public.cancel_account_deletion(), 'cancelling twice reports nothing to cancel');

select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1,
  'cancelling restores the profile');

-- Purge --------------------------------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select public.request_account_deletion();
select throws_ok($$ select private.purge_due_account_deletions() $$, '42501', null,
  'users cannot run the purge');

reset role;
select is(private.purge_due_account_deletions(), 0, 'nothing is purged before the grace period ends');
select is((select count(*)::int from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1, 'A still exists');

update public.account_deletion_requests set scheduled_for = now() - interval '1 second', requested_at = now() - interval '7 days'
where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001' and cancelled_at is null;
select is(private.purge_due_account_deletions(), 1, 'one account purged once due');

select is((select count(*)::int from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'auth user removed');
select is((select count(*)::int from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'profile removed');
select is((select count(*)::int from public.user_settings where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'settings removed');
select is((select count(*)::int from public.destinations where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'destinations removed');
select is((select count(*)::int from public.friendships where 'aaaaaaaa-0000-4000-8000-000000000001' in (user_low, user_high)), 0, 'friendships removed');
select is((select count(*)::int from public.account_deletion_requests where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'request removed');
select is((select count(*)::int from public.audit_events
           where actor_id = 'aaaaaaaa-0000-4000-8000-000000000001' or subject_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'no audit row still points at A');
select is((select count(*)::int from public.destinations where owner_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 1, 'B''s data is untouched');
select is((select count(*)::int from cron.job where jobname = 'wandering-purge-account-deletions'), 1, 'the hourly purge is scheduled');

select * from finish();
rollback;
