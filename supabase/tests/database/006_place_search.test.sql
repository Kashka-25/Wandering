-- Place search allowance: signed-in only, limited per user, and its records leave with the account.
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
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(public.geocode_allowance(), 'a signed-in user may search');
select ok((select bool_and(public.geocode_allowance()) from generate_series(2, 30)), '30 searches a minute are allowed');
select ok(not public.geocode_allowance(), 'the 31st search in a minute is refused');

select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select ok(public.geocode_allowance(), 'one person''s limit does not affect another');

select throws_ok($$ select count(*) from private.rate_limit_events $$, '42501', null,
  'users cannot read the rate-limit records');

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select public.geocode_allowance() $$, '42501', null, 'signed-out callers cannot search');
reset role;

-- Old records are pruned; a deleted account's records go with it.
insert into private.rate_limit_events (user_id, action, created_at)
values ('bbbbbbbb-0000-4000-8000-000000000002', 'geocode.day', now() - interval '2 days');
select ok(private.prune_rate_limit_events() >= 1, 'records older than a day are pruned');
select is((select count(*)::int from private.rate_limit_events
           where user_id = 'bbbbbbbb-0000-4000-8000-000000000002' and created_at < now() - interval '1 day'), 0,
  'no old record remains');

insert into public.account_deletion_requests (owner_id, requested_at, scheduled_for)
values ('aaaaaaaa-0000-4000-8000-000000000001', now() - interval '8 days', now() - interval '1 day');
select is(private.purge_due_account_deletions(), 1, 'the due account is purged');
select is((select count(*)::int from private.rate_limit_events where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'its rate-limit records are gone too');
select is((select count(*)::int from cron.job where jobname = 'wandering-prune-rate-limits'), 1, 'pruning is scheduled hourly');

select * from finish();
rollback;
