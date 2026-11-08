-- Expeditions: owner-only, synced with version checks, list shapes enforced, exported.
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
  select public.sync_push_expeditions(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', id, 'base_updated_at', base,
    'payload', jsonb_build_object('id', id, 'title', 'Portugal by train', 'description', null,
      'region_name', 'Portugal', 'start_date', '2027-05-01', 'end_date', '2027-05-14',
      'budget_amount', 1200.50, 'budget_currency', 'EUR', 'intention', 'Slow travel',
      'prep_notes', null, 'status', 'planning',
      'itinerary', jsonb_build_array(jsonb_build_object('destination_id', '00000000-0000-7000-8000-0000000000a1',
                                                        'notes', 'Arrive by train', 'arrive', '2027-05-01')),
      'checklist', '[{"id": "c1", "label": "Rail pass", "done": false}]'::jsonb,
      'companions', '[{"name": "Maya"}]'::jsonb) || extra))) -> 0
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
create temp table r as select tests.push('00000000-0000-7000-8000-0000000e0001', null) as j;
grant all on r to authenticated;
select is((select j ->> 'status' from r), 'ok', 'A creates an expedition');
select is((select (j -> 'row' ->> 'budget_amount')::numeric from r), 1200.50, 'the budget round-trips exactly');
select is((select j -> 'row' -> 'itinerary' -> 0 ->> 'notes' from r), 'Arrive by train', 'the itinerary round-trips');
select is((tests.push('00000000-0000-7000-8000-0000000e0001', null)) ->> 'status', 'ok',
  'a retried upload with no base is accepted when identical');

select is((tests.push('00000000-0000-7000-8000-0000000e0001', '2000-01-01T00:00:00Z',
  '{"title": "Changed"}')) ->> 'status', 'conflict', 'an edit from an old version is a conflict');
select is((tests.push('00000000-0000-7000-8000-0000000e0001', (select j -> 'row' ->> 'updated_at' from r),
  '{"status": "completed"}')) ->> 'status', 'ok', 'A marks it completed');

-- List shapes
select is((tests.push('00000000-0000-7000-8000-0000000e0002', null,
  '{"itinerary": [{"destination_id": "not-a-uuid"}]}')) ->> 'status', 'rejected', 'itinerary ids must be ids');
select is((tests.push('00000000-0000-7000-8000-0000000e0003', null,
  '{"checklist": [{"id": "x", "label": "  ", "done": false}]}')) ->> 'status', 'rejected', 'checklist items need words');
select is((tests.push('00000000-0000-7000-8000-0000000e0004', null,
  '{"companions": [{"name": "Maya", "user_id": "aaaaaaaa-0000-4000-8000-000000000001"}]}')) ->> 'status', 'rejected',
  'companions are names only, never links to accounts');
select is((tests.push('00000000-0000-7000-8000-0000000e0005', null,
  '{"budget_currency": null}')) ->> 'status', 'rejected', 'a budget needs a currency');
select is((tests.push('00000000-0000-7000-8000-0000000e0006', null,
  '{"end_date": "2027-04-01"}')) ->> 'status', 'rejected', 'it cannot end before it starts');

-- B sees nothing
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.expeditions), 0, 'B cannot read A''s expeditions');
select is(jsonb_array_length(public.sync_pull_expeditions()), 0, 'B pulls none of them');
select is((tests.push('00000000-0000-7000-8000-0000000e0001', null)) ->> 'status', 'rejected',
  'B cannot overwrite A''s expedition by reusing its id');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(jsonb_array_length(public.export_my_data() -> 'expeditions'), 1, 'the export includes the expedition');
select is((public.export_my_data() ->> 'format'), 'wandering-export', 'the export keeps its earlier sections');

reset role;
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is((select count(*)::int from public.expeditions where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0,
  'expeditions go with the account');

select * from finish();
rollback;
