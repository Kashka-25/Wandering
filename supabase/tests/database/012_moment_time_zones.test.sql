-- Moments keep the time zone they were written in; older apps that don't send one can't erase it.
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
create function tests.push(id uuid, base text, extra jsonb default '{}') returns jsonb language sql as $$
  select public.sync_push_moments(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', id, 'base_updated_at', base,
    'payload', jsonb_build_object('id', id, 'title', 'Tram 28 at first light', 'body', null,
      'lat', null, 'lng', null, 'place_name', 'Lisbon', 'occurred_at', '2026-04-02T06:40:00Z',
      'tags', '[]'::jsonb, 'destination_id', null) || extra))) -> 0
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');

create temp table r as select tests.push('00000000-0000-7000-8000-00000000c001', null, '{"tz": "Europe/Lisbon"}') as j;
grant all on r to authenticated;
select is((select j -> 'row' ->> 'tz' from r), 'Europe/Lisbon', 'a Moment keeps the zone it was written in');
select is((tests.push('00000000-0000-7000-8000-00000000c001', null, '{"tz": "Europe/Lisbon"}')) ->> 'status', 'ok',
  'a retried upload with the same zone is not a conflict');
select is((tests.push('00000000-0000-7000-8000-00000000c001', null)) ->> 'status', 'ok',
  'a retried upload from an older app (no zone) still matches');

-- An older app edits the Moment without sending a zone: the zone stays.
select is((tests.push('00000000-0000-7000-8000-00000000c001', (select j -> 'row' ->> 'updated_at' from r),
  '{"title": "Tram 28, again"}')) -> 'row' ->> 'tz', 'Europe/Lisbon', 'an edit without a zone keeps it');

select is((tests.push('00000000-0000-7000-8000-00000000c002', null, '{"tz": "not a zone"}')) ->> 'status',
  'rejected', 'zones must look like IANA names');
select is((tests.push('00000000-0000-7000-8000-00000000c003', null)) -> 'row' ->> 'tz', null,
  'a Moment from an older app has no zone, and reads in the phone''s');
select ok((public.export_my_data() -> 'moments' -> 0) ? 'tz', 'the export includes the zone');

select * from finish();
rollback;
