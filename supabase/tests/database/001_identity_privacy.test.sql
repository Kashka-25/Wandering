-- Identity & Accounts: sign-up defaults and cross-user isolation.
-- Users: A (owner), B (another signed-in user). Plus the anonymous role.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Test helpers (rolled back with the transaction) -----------------------------
create schema tests;
grant usage on schema tests to authenticated, anon;
create function tests.login_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function tests.login_as(uuid) to authenticated, anon;

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local', '{"handle":"amelia_e","display_name":"Amelia"}'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local', '{"handle":"AMELIA_E"}'),
  ('cccccccc-0000-4000-8000-000000000003', 'c@test.local', '{"handle":"x!"}');

-- Sign-up trigger -------------------------------------------------------------
select is((select handle from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'amelia_e', 'requested handle is used');
select is((select display_name from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'Amelia', 'display name from metadata');
select matches((select handle from public.profiles where id = 'bbbbbbbb-0000-4000-8000-000000000002'),
  '^wanderer_[0-9a-f]{12}$', 'a taken handle (case-insensitive) falls back to a generated one');
select matches((select handle from public.profiles where id = 'cccccccc-0000-4000-8000-000000000003'),
  '^wanderer_', 'an invalid handle falls back to a generated one');

select results_eq(
  $$ select tracking_mode::text, nearby_discovery_enabled, friend_requests_from
     from public.user_settings where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  $$ values ('off', false, 'everyone') $$,
  'privacy defaults: tracking off, nearby discovery off');

-- Users whose ids share a long prefix still get unique generated handles.
insert into auth.users (id, email)
  select ('20000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'prefix' || n || '@test.local'
  from generate_series(1, 5) n;
select is((select count(distinct handle)::int from public.profiles where id::text like '20000000-%'), 5,
  'generated handles are unique even when ids share a prefix');

-- Anonymous role sees nothing ---------------------------------------------------
set local role anon;
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon cannot read profiles');
select throws_ok($$ select * from public.user_settings $$, '42501', null, 'anon cannot read settings');
select throws_ok($$ select public.send_friend_request('aaaaaaaa-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot call friend RPCs');
reset role;

-- B tries to read and change A's private data ----------------------------------------
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');

select is_empty($$ select * from public.user_settings where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  'B cannot read A''s settings');
select is((select count(*)::int from public.user_settings), 1, 'B sees only their own settings row');

update public.user_settings set nearby_discovery_enabled = true
  where user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
update public.profiles set bio = 'hacked'
  where id = 'aaaaaaaa-0000-4000-8000-000000000001';

select throws_ok($$ insert into public.user_settings (user_id) values ('bbbbbbbb-0000-4000-8000-000000000002') $$,
  '42501', null, 'settings rows cannot be inserted by clients');
select throws_ok($$ delete from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$,
  '42501', null, 'profiles cannot be deleted by clients');
select throws_ok($$ insert into public.audit_events (actor_id, event) values ('aaaaaaaa-0000-4000-8000-000000000001', 'user.blocked') $$,
  '42501', null, 'audit events cannot be forged by clients');
select throws_ok($$ select private.consume_rate_limit('bbbbbbbb-0000-4000-8000-000000000002', 'x', 1, '1 hour') $$,
  '42501', null, 'private helpers are not callable by clients');

select is((select display_name from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'Amelia', 'B can read A''s public profile basics');

-- B can manage their own settings and profile.
update public.user_settings set nearby_radius_m = 5000 where user_id = 'bbbbbbbb-0000-4000-8000-000000000002';
select is((select nearby_radius_m from public.user_settings), 5000, 'B can update own settings');
select throws_ok($$ update public.user_settings set nearby_radius_m = 50 $$,
  '23514', null, 'nearby radius is bounded');
select throws_ok($$ update public.profiles set created_at = now() where id = 'bbbbbbbb-0000-4000-8000-000000000002' $$,
  '42501', null, 'system columns are not client-writable');

reset role;
select is((select nearby_discovery_enabled from public.user_settings where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  false, 'B''s update to A''s settings had no effect');
select is((select bio from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  null, 'B''s update to A''s profile had no effect');

-- Settings sync relies on server-side updated_at.
update public.user_settings set updated_at = '2000-01-01' where user_id = 'bbbbbbbb-0000-4000-8000-000000000002';
select isnt((select updated_at from public.user_settings where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'),
  '2000-01-01'::timestamptz, 'updated_at is always set by the server');

-- Account deletion cascades.
delete from auth.users where id = 'cccccccc-0000-4000-8000-000000000003';
select is_empty($$ select 1 from public.profiles where id = 'cccccccc-0000-4000-8000-000000000003'
                   union all select 1 from public.user_settings where user_id = 'cccccccc-0000-4000-8000-000000000003' $$,
  'deleting an account removes its profile and settings');

select * from finish();
rollback;
