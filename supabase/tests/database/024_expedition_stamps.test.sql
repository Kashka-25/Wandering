-- Passport stamps (ADR 0021): an expedition keeps the days it was charted and completed, they come
-- back on pull, and an older app that doesn't know about them never clears them.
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
create function tests.push_expedition(id uuid, base timestamptz, payload jsonb) returns jsonb language sql as $$
  select public.sync_push_expeditions(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', id, 'base_updated_at', base,
    'payload', jsonb_build_object('id', id, 'title', 'India, Bali, home') || payload))) -> 0
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is((tests.push_expedition('00000000-0000-7000-8000-0000000000f1', null,
  jsonb_build_object('charted_on', '2026-11-18'))) ->> 'status', 'ok', 'A charts an expedition');
select is((select r ->> 'charted_on' from (select jsonb_array_elements(public.sync_pull_expeditions()) r) x),
  '2026-11-18', 'the charted day comes back on pull');

select is((tests.push_expedition('00000000-0000-7000-8000-0000000000f1',
  (select updated_at from public.expeditions where id = '00000000-0000-7000-8000-0000000000f1'),
  jsonb_build_object('title', 'India, Bali and home'))) ->> 'status', 'ok', 'an older app saves a change');
select is((select charted_on from public.expeditions where id = '00000000-0000-7000-8000-0000000000f1'),
  date '2026-11-18', 'and the stamp stays');

select is((tests.push_expedition('00000000-0000-7000-8000-0000000000f1',
  (select updated_at from public.expeditions where id = '00000000-0000-7000-8000-0000000000f1'),
  jsonb_build_object('status', 'completed', 'charted_on', '2026-11-18', 'completed_on', '2026-12-22')))
  ->> 'status', 'ok', 'A completes it');
select is((select completed_on from public.expeditions where id = '00000000-0000-7000-8000-0000000000f1'),
  date '2026-12-22', 'the completed day is kept');

select is((tests.push_expedition('00000000-0000-7000-8000-0000000000f2', null,
  jsonb_build_object('charted_on', '1999-01-01'))) ->> 'status', 'rejected', 'an impossible date is refused');

select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.expeditions), 0, 'B cannot see A''s stamps');

select * from finish();
rollback;
