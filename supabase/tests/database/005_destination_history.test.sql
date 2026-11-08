-- Destination status history: recorded on create and on each change, owner-only, append-only,
-- included in the export, and gone with the account.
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
create function tests.push(op text, id uuid, base text, status text) returns jsonb language sql as $$
  select public.sync_push_destinations(jsonb_build_array(jsonb_build_object(
    'op', op, 'id', id, 'base_updated_at', base,
    'payload', jsonb_build_object('id', id, 'name', 'Lisbon', 'lat', 38.72, 'lng', -9.14,
      'place_ref', null, 'description', null, 'intention', null, 'notes', null,
      'status', status, 'tags', '[]'::jsonb, 'est_start', null, 'est_end', null)))) -> 0
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table r as select tests.push('upsert', '00000000-0000-7000-8000-0000000000a1', null, 'wishlist') as j;
grant all on r to authenticated;
select is((select j ->> 'status' from r), 'ok', 'A saves a place');

select is((select count(*)::int from public.destination_status_events), 1, 'saving records a first event');
select ok((select from_status is null and to_status = 'wishlist' from public.destination_status_events),
  'the first event has no previous status');

-- Change status: wishlist -> planned.
create temp table r2 as select tests.push('upsert', '00000000-0000-7000-8000-0000000000a1',
  (select j -> 'row' ->> 'updated_at' from r), 'planned') as j;
grant all on r2 to authenticated;
select is((select j ->> 'status' from r2), 'ok', 'A plans the trip');
select results_eq(
  $$ select from_status::text, to_status::text from public.destination_status_events order by id $$,
  $$ values (null::text, 'wishlist'), ('wishlist', 'planned') $$,
  'history holds both steps in order');

-- A save without a status change adds nothing.
select tests.push('upsert', '00000000-0000-7000-8000-0000000000a1',
  (select j -> 'row' ->> 'updated_at' from r2), 'planned');
select is((select count(*)::int from public.destination_status_events), 2, 'editing other fields adds no event');

-- History cannot be forged or rewritten.
select throws_ok($$ insert into public.destination_status_events (destination_id, owner_id, to_status)
                    values ('00000000-0000-7000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-000000000001', 'visited') $$,
  '42501', null, 'owners cannot add history directly');
select throws_ok($$ update public.destination_status_events set to_status = 'visited' $$,
  '42501', null, 'owners cannot edit history');
select throws_ok($$ delete from public.destination_status_events $$,
  '42501', null, 'owners cannot delete history');

select is((select jsonb_array_length(public.export_my_data() -> 'destination_status_history')), 2,
  'the export includes the history');
select is((select public.export_my_data() ->> 'format'), 'wandering-export', 'the export keeps its v1 fields');

-- Another user sees nothing.
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.destination_status_events), 0, 'B cannot see A''s history');
select is((select jsonb_array_length(public.export_my_data() -> 'destination_status_history')), 0,
  'B''s export has none of A''s history');

-- Account purge removes history too.
reset role;
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is((select count(*)::int from public.destination_status_events
           where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'
              or destination_id = '00000000-0000-7000-8000-0000000000a1'), 0,
  'deleting the account removes its history');

select * from finish();
rollback;
