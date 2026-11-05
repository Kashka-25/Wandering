-- Moment photos: a private bucket, owner-only folders, metadata that never points at a missing file,
-- deletion that cascades from Moments, and cleanup that only the server can run.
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
create function tests.photo(id uuid, moment uuid, owner uuid) returns jsonb language sql as $$
  select public.sync_push_moment_photos(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', id, 'base_updated_at', null,
    'payload', jsonb_build_object('id', id, 'moment_id', moment,
      'object_path', owner::text || '/' || id::text || '.jpg',
      'width', 1600, 'height', 1200, 'bytes', 250000, 'position', 0)))) -> 0
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');
insert into public.moments (id, owner_id, title, occurred_at) values
  ('00000000-0000-7000-8000-00000000a001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Sunrise', now()),
  ('00000000-0000-7000-8000-00000000b001', 'bbbbbbbb-0000-4000-8000-000000000002', 'B''s', now());

select is((select public from storage.buckets where id = 'private-media'), false, 'the photo bucket is private');
select is((select allowed_mime_types from storage.buckets where id = 'private-media'), array['image/jpeg'],
  'the bucket accepts only JPEG (re-encoded on the phone)');

-- Storage folders ---------------------------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select lives_ok($$ insert into storage.objects (bucket_id, name, owner_id)
                   values ('private-media', 'aaaaaaaa-0000-4000-8000-000000000001/00000000-0000-7000-8000-0000000000f1.jpg',
                           'aaaaaaaa-0000-4000-8000-000000000001') $$,
  'A can upload into A''s own folder');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner_id)
                    values ('private-media', 'bbbbbbbb-0000-4000-8000-000000000002/x.jpg',
                            'aaaaaaaa-0000-4000-8000-000000000001') $$,
  '42501', null, 'A cannot upload into B''s folder');

-- Metadata ---------------------------------------------------------------------------------
select is((tests.photo('00000000-0000-7000-8000-0000000000f2', '00000000-0000-7000-8000-00000000a001',
  'aaaaaaaa-0000-4000-8000-000000000001')) ->> 'status', 'rejected',
  'a photo row is refused until its file has been uploaded');
select is((tests.photo('00000000-0000-7000-8000-0000000000f1', '00000000-0000-7000-8000-00000000a001',
  'aaaaaaaa-0000-4000-8000-000000000001')) ->> 'status', 'ok', 'A attaches the uploaded photo to A''s Moment');
select is((tests.photo('00000000-0000-7000-8000-0000000000f1', '00000000-0000-7000-8000-00000000a001',
  'aaaaaaaa-0000-4000-8000-000000000001')) ->> 'status', 'ok', 'a retried upload is accepted');
select is((tests.photo('00000000-0000-7000-8000-0000000000f1', '00000000-0000-7000-8000-00000000b001',
  'aaaaaaaa-0000-4000-8000-000000000001')) -> 'row' ->> 'moment_id', '00000000-0000-7000-8000-00000000a001',
  'a photo cannot be moved to another Moment');

-- B sees none of it -------------------------------------------------------------------------
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from storage.objects where bucket_id = 'private-media'
           and name like 'aaaaaaaa%'), 0, 'B cannot see A''s files');
select is((select count(*)::int from public.moment_photos), 0, 'B cannot see A''s photo rows');
select lives_ok($$ insert into storage.objects (bucket_id, name, owner_id)
                   values ('private-media', 'bbbbbbbb-0000-4000-8000-000000000002/y.jpg',
                           'bbbbbbbb-0000-4000-8000-000000000002') $$,
  'B can upload into B''s own folder');
select is((tests.photo('00000000-0000-7000-8000-0000000000f9', '00000000-0000-7000-8000-00000000a001',
  'bbbbbbbb-0000-4000-8000-000000000002')) ->> 'status', 'rejected', 'B cannot attach a photo to A''s Moment');
select throws_ok($$ select public.media_cleanup_work() $$, '42501', null, 'users cannot ask for cleanup work');

select is((tests.photo('00000000-0000-7000-8000-0000000000f3', '00000000-0000-7000-8000-00000000a001',
  'aaaaaaaa-0000-4000-8000-000000000001')) ->> 'status', 'rejected',
  'still no row without its file (f3 was never uploaded)');

-- Deleting the Moment deletes its photo; the server then knows the file must go -------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
update public.moments set deleted_at = now() where id = '00000000-0000-7000-8000-00000000a001';
select ok((select deleted_at is not null from public.moment_photos where id = '00000000-0000-7000-8000-0000000000f1'),
  'deleting a Moment deletes its photos');

reset role;
insert into storage.objects (bucket_id, name, owner_id) values
  ('private-media', 'aaaaaaaa-0000-4000-8000-000000000001/00000000-0000-7000-8000-0000000000f4.jpg',
   'aaaaaaaa-0000-4000-8000-000000000001');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is((tests.photo('00000000-0000-7000-8000-0000000000f4', '00000000-0000-7000-8000-00000000a001',
  'aaaaaaaa-0000-4000-8000-000000000001')) ->> 'status', 'rejected',
  'a photo cannot be added to a deleted Moment');

reset role;
select is((select jsonb_array_length(public.media_cleanup_work() -> 'photos')), 1, 'cleanup sees the deleted photo''s file');
select public.media_cleanup_done(array['00000000-0000-7000-8000-0000000000f1'::uuid], '{}');
select is((select jsonb_array_length(public.media_cleanup_work() -> 'photos')), 0, 'and forgets it once removed');

-- Account purge queues the whole folder ------------------------------------------------------
insert into public.account_deletion_requests (owner_id, requested_at, scheduled_for)
values ('aaaaaaaa-0000-4000-8000-000000000001', now() - interval '8 days', now() - interval '1 day');
select is(private.purge_due_account_deletions(), 1, 'A''s account is purged');
select ok((public.media_cleanup_work() -> 'folders') ? 'aaaaaaaa-0000-4000-8000-000000000001',
  'A''s whole photo folder is queued for removal');
select is((select count(*)::int from cron.job where jobname = 'wandering-media-cleanup'), 1, 'cleanup runs every 15 minutes');

select * from finish();
rollback;
