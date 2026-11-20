-- Entitlements: people read only their own; only the server grants or revokes. Ask the atlas:
-- only with the Celestial Atlas, at most the daily limit, and nothing of the question is kept.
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
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');

-- Nobody signed in can grant themselves access.
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select throws_ok($$ select public.grant_entitlement('bbbbbbbb-0000-4000-8000-000000000002', 'celestial_atlas') $$,
  '42501', null, 'a user cannot grant themselves the Celestial Atlas');
select throws_ok($$ insert into public.entitlements (user_id, product, source)
  values ('bbbbbbbb-0000-4000-8000-000000000002', 'celestial_atlas', 'tester') $$,
  '42501', null, 'nor write an entitlement row');
select is(public.has_entitlement('celestial_atlas'), false, 'B has no access');
select is(public.note_atlas_question(), 'no_entitlement', 'so B cannot ask the atlas');

-- The server grants A access (a tester).
reset role;
select ok(public.grant_entitlement('aaaaaaaa-0000-4000-8000-000000000001', 'celestial_atlas', 'tester') > 0,
  'the server grants a tester access');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(public.has_entitlement('celestial_atlas'), true, 'A has access');
select is((select count(*)::int from public.entitlements), 1, 'A sees their own entitlement');
select throws_ok($$ update public.entitlements set expires_at = null $$, '42501', null,
  'A cannot change it');
select is((public.export_my_data() -> 'entitlements' -> 0 ->> 'source'), 'tester', 'it is in A''s export');

-- The daily limit, counted without the question.
select is(public.note_atlas_question(2), 'ok', 'A asks a first question');
select is(public.note_atlas_question(2), 'ok', 'and a second');
select is(public.note_atlas_question(2), 'limit', 'the third in a day is over the limit');
select throws_ok($$ select count(*) from private.atlas_questions $$, '42501', null,
  'A cannot read the question log');

select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.entitlements), 0, 'B cannot see A''s entitlement');

reset role;
select is((select count(*)::int from private.atlas_questions), 2, 'two questions were counted');
select ok(not exists (select 1 from information_schema.columns
                      where table_schema = 'private' and table_name = 'atlas_questions'
                        and column_name not in ('user_id', 'asked_at')),
  'the log keeps only who and when, never the question');

-- Revoking ends access.
select is(public.revoke_entitlement('aaaaaaaa-0000-4000-8000-000000000001', 'celestial_atlas'), 1,
  'the server revokes A''s access');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(public.has_entitlement('celestial_atlas'), false, 'A no longer has access');
select is(public.note_atlas_question(), 'no_entitlement', 'and can no longer ask');

-- An expired grant gives no access.
reset role;
select public.grant_entitlement('bbbbbbbb-0000-4000-8000-000000000002', 'celestial_atlas', 'promo',
  now() - interval '1 day');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.has_entitlement('celestial_atlas'), false, 'an expired grant gives no access');

-- Deleting the account removes its entitlements and question log.
reset role;
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is((select count(*)::int from public.entitlements
           where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'deleting the account removes them');
select is((select count(*)::int from private.atlas_questions), 0, 'and the question log');

select * from finish();
rollback;
