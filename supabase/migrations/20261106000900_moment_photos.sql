-- Wandering — photos on Moments (Phase 2d; DATABASE_SCHEMA §5, PRIVACY_MODEL T6).
--
-- * Files live in the private `private-media` bucket at `{owner_id}/{photo_id}.jpg`. Only the owner
--   can read, add or remove them (storage RLS below). Other devices get short-lived signed URLs.
-- * The phone re-encodes every photo before upload, which removes EXIF (including GPS), and checks
--   the bytes before sending. The bucket accepts only JPEG up to 10 MB.
-- * `moment_photos` holds the metadata and syncs like Moments. Deleting a photo, its Moment, or the
--   whole account tombstones or removes the rows; the files are then removed by the `media-cleanup`
--   Edge Function (files can only be deleted through the Storage API, not by SQL).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('private-media', 'private-media', false, 10485760, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Owner-only access to their own folder. No update: a photo's file never changes once uploaded.
create policy private_media_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'private-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy private_media_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'private-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy private_media_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'private-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- moment_photos
-- ---------------------------------------------------------------------------
create table public.moment_photos (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  moment_id   uuid not null references public.moments (id) on delete cascade,
  object_path text not null,
  width       integer not null check (width between 1 and 10000),
  height      integer not null check (height between 1 and 10000),
  bytes       integer not null check (bytes between 1 and 10485760),
  position    integer not null default 0 check (position between 0 and 99),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  -- When media-cleanup removed the file of a deleted photo.
  file_removed_at timestamptz,
  check (object_path = owner_id::text || '/' || id::text || '.jpg')
);
create index moment_photos_moment on public.moment_photos (moment_id, position) where deleted_at is null;
create index moment_photos_sync on public.moment_photos (owner_id, updated_at, id);
create index moment_photos_cleanup on public.moment_photos (deleted_at)
  where deleted_at is not null and file_removed_at is null;

create trigger moment_photos_updated_at before update on public.moment_photos
  for each row execute function private.set_updated_at();

alter table public.moment_photos enable row level security;
alter table public.moment_photos force row level security;
revoke all on table public.moment_photos from anon, authenticated;
grant select, insert on table public.moment_photos to authenticated;
grant update (position, deleted_at) on table public.moment_photos to authenticated;

create policy moment_photos_select_own on public.moment_photos
  for select to authenticated using (owner_id = (select auth.uid()));
create policy moment_photos_insert_own on public.moment_photos
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.moments m
                where m.id = moment_id and m.owner_id = (select auth.uid()) and m.deleted_at is null)
  );
create policy moment_photos_update_own on public.moment_photos
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Deleting a Moment deletes its photos too (so their files are cleaned up).
create function private.cascade_moment_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.moment_photos set deleted_at = new.deleted_at
    where moment_id = new.id and deleted_at is null;
  end if;
  return null;
end $$;
revoke all on function private.cascade_moment_delete() from public, anon, authenticated;
create trigger moments_cascade_delete after update of deleted_at on public.moments
  for each row execute function private.cascade_moment_delete();

-- ---------------------------------------------------------------------------
-- Sync (same contract as the other tables). Photos are added or removed, never edited,
-- except their order.
-- ---------------------------------------------------------------------------
create function private.photo_json(p public.moment_photos)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'moment_id', p.moment_id, 'object_path', p.object_path, 'width', p.width,
    'height', p.height, 'bytes', p.bytes, 'position', p.position,
    'created_at', p.created_at, 'updated_at', p.updated_at, 'deleted_at', p.deleted_at);
$$;
revoke all on function private.photo_json(public.moment_photos) from public, anon;
grant execute on function private.photo_json(public.moment_photos) to authenticated;

create function public.sync_push_moment_photos(items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb; v_id uuid; v_op text; v_base timestamptz; p jsonb;
  cur public.moment_photos; v_found boolean; results jsonb := '[]'::jsonb; res jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then
    raise exception 'Send between 0 and 500 items per call.' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    begin
      v_id := (item ->> 'id')::uuid; v_op := item ->> 'op';
      v_base := (item ->> 'base_updated_at')::timestamptz; p := coalesce(item -> 'payload', '{}'::jsonb);
      select * into cur from public.moment_photos where id = v_id;
      v_found := found;
      if v_op = 'upsert' then
        if (p ->> 'id')::uuid is distinct from v_id then
          raise exception 'Payload id does not match item id.' using errcode = '22023';
        end if;
        if not v_found then
          -- The file must already be in the owner's folder: metadata never points at nothing.
          if not exists (select 1 from storage.objects o
                         where o.bucket_id = 'private-media' and o.name = p ->> 'object_path') then
            raise exception 'The photo file has not been uploaded yet.' using errcode = '22023';
          end if;
          insert into public.moment_photos (id, moment_id, object_path, width, height, bytes, position)
          values (v_id, (p ->> 'moment_id')::uuid, p ->> 'object_path', (p ->> 'width')::int,
                  (p ->> 'height')::int, (p ->> 'bytes')::int, coalesce((p ->> 'position')::int, 0))
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.photo_json(cur));
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.photo_json(cur));
        elsif v_base is null or cur.updated_at = v_base or cur.position = coalesce((p ->> 'position')::int, 0) then
          -- Only the order can change, and the latest order wins: nothing worth a conflict.
          update public.moment_photos set position = coalesce((p ->> 'position')::int, 0)
          where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.photo_json(cur));
        else
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.photo_json(cur));
        end if;
      elsif v_op = 'delete' then
        if not v_found then res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', null);
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.photo_json(cur));
        else
          -- Deleting is always honoured, whatever else changed: a removed photo stays removed.
          update public.moment_photos set deleted_at = now() where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.photo_json(cur));
        end if;
      else
        raise exception 'Unknown op "%".', v_op using errcode = '22023';
      end if;
    exception when others then
      res := jsonb_build_object('id', item ->> 'id', 'status', 'rejected',
        'reason', case when sqlstate = '23505' then 'This id is already in use.'
                       when sqlstate = '42501' then 'That Moment is not yours, or no longer exists.'
                       else sqlerrm end);
    end;
    results := results || jsonb_build_array(res);
  end loop;
  return results;
end $$;

create function public.sync_pull_moment_photos(
  since_updated_at timestamptz default null, since_id uuid default null, max_rows integer default 200)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(private.photo_json(p) order by p.updated_at, p.id), '[]'::jsonb)
  from (
    select * from public.moment_photos
    where owner_id = (select auth.uid())
      and (since_updated_at is null
           or (updated_at, id) > (since_updated_at, coalesce(since_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by updated_at, id
    limit least(greatest(coalesce(max_rows, 200), 1), 500)
  ) p;
$$;

revoke all on function public.sync_push_moment_photos(jsonb) from public, anon;
revoke all on function public.sync_pull_moment_photos(timestamptz, uuid, integer) from public, anon;
grant execute on function public.sync_push_moment_photos(jsonb) to authenticated;
grant execute on function public.sync_pull_moment_photos(timestamptz, uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- File cleanup. The `media-cleanup` Edge Function asks for work, removes the files through the
-- Storage API, and reports back. Both functions are for the service role only.
-- ---------------------------------------------------------------------------
create table private.media_cleanup_folders (
  owner_id    uuid primary key,
  queued_at   timestamptz not null default now()
);

create function public.media_cleanup_work(max_items integer default 200)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.object_path))
      from (select id, object_path from public.moment_photos
            where deleted_at is not null and file_removed_at is null
            order by deleted_at limit max_items) p), '[]'::jsonb),
    'folders', coalesce((
      select jsonb_agg(f.owner_id) from (select owner_id from private.media_cleanup_folders
                                         order by queued_at limit 20) f), '[]'::jsonb));
$$;

create function public.media_cleanup_done(photo_ids uuid[], folder_owner_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  update public.moment_photos set file_removed_at = now()
  where id = any (photo_ids) and deleted_at is not null and file_removed_at is null;
  delete from private.media_cleanup_folders where owner_id = any (folder_owner_ids);
$$;

revoke all on function public.media_cleanup_work(integer) from public, anon, authenticated;
revoke all on function public.media_cleanup_done(uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.media_cleanup_work(integer) to service_role;
grant execute on function public.media_cleanup_done(uuid[], uuid[]) to service_role;

-- Account purge queues the person's whole folder before their rows disappear.
create or replace function private.purge_due_account_deletions()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  due uuid[];
begin
  select coalesce(array_agg(owner_id), '{}') into due
  from public.account_deletion_requests
  where cancelled_at is null and scheduled_for <= now();

  if cardinality(due) = 0 then
    return 0;
  end if;

  insert into private.media_cleanup_folders (owner_id)
  select unnest(due) on conflict (owner_id) do nothing;
  update public.audit_events set subject_id = null where subject_id = any (due);
  insert into public.audit_events (actor_id, event, meta)
  select null, 'account.deleted', '{}'::jsonb from unnest(due);
  delete from private.rate_limit_events where user_id = any (due);
  delete from auth.users where id = any (due);
  return cardinality(due);
end $$;
revoke all on function private.purge_due_account_deletions() from public, anon, authenticated;

-- Every 15 minutes, call media-cleanup if this environment has been configured with its address
-- and shared secret (Vault secrets `wandering_functions_url` and `wandering_media_cleanup_secret`).
create extension if not exists pg_net;

create function private.request_media_cleanup()
returns void language plpgsql security definer set search_path = '' as $$
declare
  base text := (select decrypted_secret from vault.decrypted_secrets where name = 'wandering_functions_url');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'wandering_media_cleanup_secret');
begin
  if base is null or secret is null then
    return; -- not configured here (e.g. CI); nothing to call
  end if;
  perform net.http_post(
    url := base || '/media-cleanup',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cleanup-secret', secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end $$;
revoke all on function private.request_media_cleanup() from public, anon, authenticated;

select cron.schedule('wandering-media-cleanup', '*/15 * * * *', 'select private.request_media_cleanup()');

-- ---------------------------------------------------------------------------
-- Export: list photos (their files are fetched by the app, which adds them to the export).
-- ---------------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.export_my_data_base() || jsonb_build_object(
    'destination_status_history', coalesce((
      select jsonb_agg(jsonb_build_object(
               'destination_id', e.destination_id, 'from', e.from_status, 'to', e.to_status, 'at', e.changed_at)
             order by e.changed_at, e.id)
      from public.destination_status_events e where e.owner_id = (select auth.uid())
    ), '[]'::jsonb),
    'visits', coalesce((
      select jsonb_agg(private.visit_json(v) - 'deleted_at' order by v.arrived_at, v.id)
      from public.destination_visits v
      where v.owner_id = (select auth.uid()) and v.deleted_at is null
    ), '[]'::jsonb),
    'moments', coalesce((
      select jsonb_agg(private.moment_json(m) - 'deleted_at' order by m.occurred_at, m.id)
      from public.moments m
      where m.owner_id = (select auth.uid()) and m.deleted_at is null
    ), '[]'::jsonb),
    'moment_photos', coalesce((
      select jsonb_agg(private.photo_json(p) - 'deleted_at' order by p.moment_id, p.position, p.id)
      from public.moment_photos p
      where p.owner_id = (select auth.uid()) and p.deleted_at is null
    ), '[]'::jsonb)
  );
$$;
