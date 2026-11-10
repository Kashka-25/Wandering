-- Raw journey points: owner-only, only into your own saved journey and within its time, idempotent,
-- removed with the journey, purged on the owner's retention choice, exported, never readable by others.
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
-- n points a minute apart from 07:00, walking east through Alfama.
create function tests.pts(n integer, from_min integer default 0) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object(
    'recorded_at', ('2026-04-03T07:00:00Z'::timestamptz + make_interval(mins => from_min + i))::text,
    'lat', 38.7101, 'lng', -9.1366 + (from_min + i) * 0.0003, 'accuracy_m', 6, 'heading', 450))
  from generate_series(0, n - 1) i;
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');
insert into public.journeys (id, owner_id, title, started_at, ended_at, created_at) values
  ('00000000-0000-7000-8000-0000000a0001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Morning walk',
   '2026-04-03T07:00:00Z', '2026-04-03T07:40:00Z', now()),
  ('00000000-0000-7000-8000-0000000a0002', 'aaaaaaaa-0000-4000-8000-000000000001', 'Last spring',
   '2026-04-03T07:00:00Z', '2026-04-03T07:40:00Z', now() - interval '400 days'),
  ('00000000-0000-7000-8000-0000000a0003', 'aaaaaaaa-0000-4000-8000-000000000001', 'Last month',
   '2026-04-03T07:00:00Z', '2026-04-03T07:40:00Z', now() - interval '45 days'),
  ('00000000-0000-7000-8000-0000000b0001', 'bbbbbbbb-0000-4000-8000-000000000002', 'B''s walk',
   '2026-04-03T07:00:00Z', '2026-04-03T07:40:00Z', now());

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is((public.upload_track_points('00000000-0000-7000-8000-0000000a0001', tests.pts(30))) ->> 'added', '30',
  'A backs up 30 points of a saved journey');
select is((public.upload_track_points('00000000-0000-7000-8000-0000000a0001', tests.pts(35))) ->> 'added', '5',
  'a retried batch adds only what is new');
select is((select count(*)::int from public.journey_track_points), 35, 'A reads A''s own points');
select is((select heading from public.journey_track_points order by recorded_at limit 1), 90::real,
  'headings are kept within 0–360°');
select throws_ok($$ select public.upload_track_points('00000000-0000-7000-8000-0000000a0001', tests.pts(1, 120)) $$,
  '22023', null, 'a point outside the journey''s time is refused');
select throws_ok($$ select public.upload_track_points('00000000-0000-7000-8000-0000000b0001', tests.pts(1)) $$,
  '42501', null, 'A cannot add points to B''s journey');
select throws_ok($$ select public.upload_track_points('00000000-0000-7000-8000-0000000a0001',
  (select jsonb_agg(p) from jsonb_array_elements(tests.pts(1)) p, generate_series(1, 501))) $$,
  '22023', null, 'no more than 500 points per call');
select throws_ok($$ insert into public.journey_track_points (journey_id, owner_id, recorded_at, location)
  values ('00000000-0000-7000-8000-0000000a0001', 'aaaaaaaa-0000-4000-8000-000000000001', now(),
          'SRID=4326;POINT(0 0)') $$,
  '42501', null, 'nobody writes points directly, only through the checked upload');
select ok((public.export_my_data() -> 'journey_track_points' -> '00000000-0000-7000-8000-0000000a0001') is not null
  and jsonb_array_length(public.export_my_data() -> 'journey_track_points' -> '00000000-0000-7000-8000-0000000a0001') = 35,
  'A''s export includes the raw points');
select public.upload_track_points('00000000-0000-7000-8000-0000000a0002', tests.pts(10));
select public.upload_track_points('00000000-0000-7000-8000-0000000a0003', tests.pts(10));

-- B sees none of A's points, even knowing the journey.
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.journey_track_points), 0, 'B cannot read A''s points');
select is((public.export_my_data() -> 'journey_track_points'), '{}'::jsonb, 'B''s export has none of A''s points');
select public.upload_track_points('00000000-0000-7000-8000-0000000b0001', tests.pts(10));

-- Retention, run as the nightly job.
reset role;
select is(private.purge_expired_track_points(), 10, 'the default 365 days removes the 400-day-old journey''s points');
select is((select count(*)::int from public.journey_track_points where journey_id = '00000000-0000-7000-8000-0000000a0003'), 10,
  'a 45-day-old journey keeps its detail under 365 days');
update public.user_settings set raw_track_retention = '30d' where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is(private.purge_expired_track_points(), 10, 'choosing 30 days removes the 45-day-old detail');
update public.user_settings set raw_track_retention = 'forever' where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is(private.purge_expired_track_points(), 0, 'nothing is removed when kept forever');
select is((select count(*)::int from public.journeys where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 3,
  'the journeys themselves (and their simplified paths) stay');
select ok((select count(*) from cron.job where jobname = 'wandering-purge-track-points') = 1, 'the purge runs nightly');

-- Deleting a journey removes its detail at once; deleting the account removes everything.
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
update public.journeys set deleted_at = now() where id = '00000000-0000-7000-8000-0000000a0001';
select is((select count(*)::int from public.journey_track_points where journey_id = '00000000-0000-7000-8000-0000000a0001'), 0,
  'a deleted journey''s raw points are gone at once');
select throws_ok($$ select public.upload_track_points('00000000-0000-7000-8000-0000000a0001', tests.pts(1)) $$,
  '42501', null, 'and a deleted journey takes no more');
reset role;
delete from auth.users where id = 'bbbbbbbb-0000-4000-8000-000000000002';
select is((select count(*)::int from public.journey_track_points where owner_id = 'bbbbbbbb-0000-4000-8000-000000000002'), 0,
  'deleting an account removes its points');

select * from finish();
rollback;
