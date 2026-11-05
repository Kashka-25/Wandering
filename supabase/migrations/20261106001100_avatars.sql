-- Wandering — profile photos (Phase 2e; DATABASE_SCHEMA §5 "avatars" bucket).
--
-- * One file per person at `avatars/{user_id}/avatar.jpg`, re-encoded on the phone (no EXIF/GPS).
-- * Readable by signed-in people who can see that person's profile. The profile read policy already
--   hides blocked people (either direction) and accounts awaiting deletion, so the avatar follows.
-- * `profiles.avatar_updated_at` says a photo exists and when it changed (so devices refresh).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy avatars_select_visible on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and exists (select 1 from public.profiles p where p.id::text = (storage.foldername(name))[1])
  );
create policy avatars_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');
create policy avatars_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg')
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');
create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');

alter table public.profiles add column avatar_updated_at timestamptz;
grant update (avatar_updated_at) on table public.profiles to authenticated;

-- Account purge already queues the person's folder; media-cleanup empties it in both buckets.
