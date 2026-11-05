-- Profile photos: one file per person, visible exactly when their profile is visible.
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

select is((select public from storage.buckets where id = 'avatars'), false, 'the avatar bucket is not public');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select lives_ok($$ insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'aaaaaaaa-0000-4000-8000-000000000001/avatar.jpg', 'aaaaaaaa-0000-4000-8000-000000000001') $$,
  'A uploads A''s avatar');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'aaaaaaaa-0000-4000-8000-000000000001/other.jpg', 'aaaaaaaa-0000-4000-8000-000000000001') $$,
  '42501', null, 'only the one avatar file name is allowed');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'bbbbbbbb-0000-4000-8000-000000000002/avatar.jpg', 'aaaaaaaa-0000-4000-8000-000000000001') $$,
  '42501', null, 'A cannot set B''s avatar');
update public.profiles set avatar_updated_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select ok((select avatar_updated_at is not null from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  'A records that A has a photo');

select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'
           and name = 'aaaaaaaa-0000-4000-8000-000000000001/avatar.jpg'), 1, 'B can see A''s avatar');

-- After a block, in either direction, the avatar disappears with the profile.
reset role;
insert into public.blocks (blocker_id, blocked_id)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'
           and name like 'aaaaaaaa%'), 0, 'a blocked person cannot see the avatar');
reset role;
delete from public.blocks;

-- While deletion is pending, the profile and its avatar are hidden from others.
update public.profiles set deleted_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'
           and name like 'aaaaaaaa%'), 0, 'an account awaiting deletion shows no avatar');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'
           and name like 'aaaaaaaa%'), 1, 'A still sees A''s own avatar');
-- Files are removed through the Storage API (SQL deletes are blocked by Supabase); the rule must exist.
select ok(exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'avatars_delete_own'),
  'people can remove their own avatar');

select * from finish();
rollback;
