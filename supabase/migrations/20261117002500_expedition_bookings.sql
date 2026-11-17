-- Wandering — bookings and ticket files on expeditions (ADR 0018).
--
-- * `expeditions.bookings` is a fourth short list inside the expedition record (ADR 0013): flights,
--   stays and other legs, each with a status (idea, to book, booked, cancelled), local times as printed
--   on the ticket, a booking reference and a price.
-- * Ticket files (PDF, or a photo of a ticket re-encoded on the phone as JPEG) live in the private
--   `private-documents` bucket at `{owner_id}/{document_id}.pdf|.jpg`. Only the owner can read, add or
--   remove them. `expedition_documents` holds the metadata and syncs like Moment photos: the file is
--   uploaded first and the row is refused until it exists. Deleting a document or its expedition
--   tombstones the row; `media-cleanup` then removes the file.

-- ---------------------------------------------------------------------------
-- Bookings list
-- ---------------------------------------------------------------------------
create function private.valid_expedition_bookings(bookings jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare b jsonb;
begin
  if jsonb_typeof(bookings) <> 'array' or jsonb_array_length(bookings) > 60 then
    return false;
  end if;
  for b in select * from jsonb_array_elements(bookings) loop
    if jsonb_typeof(b) <> 'object'
       or char_length(coalesce(b ->> 'id', '')) not between 1 and 64
       or coalesce(b ->> 'kind', '') not in ('flight', 'stay', 'train', 'bus', 'ferry', 'car', 'activity', 'other')
       or coalesce(b ->> 'status', '') not in ('idea', 'to_book', 'booked', 'cancelled')
       or char_length(trim(coalesce(b ->> 'title', ''))) not between 1 and 200
       or coalesce(b ->> 'starts_at', '2000-01-01') !~ '^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$'
       or coalesce(b ->> 'ends_at', '2000-01-01') !~ '^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$'
       or char_length(coalesce(b ->> 'origin', '')) > 120
       or char_length(coalesce(b ->> 'destination', '')) > 120
       or char_length(coalesce(b ->> 'provider', '')) > 120
       or char_length(coalesce(b ->> 'reference', '')) > 64
       or char_length(coalesce(b ->> 'notes', '')) > 2000
       or (b ? 'price_amount') <> (b ? 'price_currency')
       or (b ? 'price_amount' and (jsonb_typeof(b -> 'price_amount') <> 'number'
                                   or (b ->> 'price_amount')::numeric < 0
                                   or (b ->> 'price_amount')::numeric >= 1e10))
       or (b ? 'price_currency' and coalesce(b ->> 'price_currency', '') !~ '^[A-Z]{3}$')
       or exists (select 1 from jsonb_object_keys(b) k
                  where k not in ('id', 'kind', 'status', 'title', 'starts_at', 'ends_at', 'origin',
                                  'destination', 'provider', 'reference', 'price_amount', 'price_currency',
                                  'notes')) then
      return false;
    end if;
  end loop;
  return (select count(distinct e ->> 'id') = jsonb_array_length(bookings)
          from jsonb_array_elements(bookings) e);
end $$;

alter table public.expeditions
  add column bookings jsonb not null default '[]' check (private.valid_expedition_bookings(bookings));
grant update (bookings) on table public.expeditions to authenticated;

create or replace function private.expedition_json(x public.expeditions)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', x.id, 'title', x.title, 'description', x.description, 'region_name', x.region_name,
    'start_date', x.start_date, 'end_date', x.end_date, 'budget_amount', x.budget_amount,
    'budget_currency', x.budget_currency, 'intention', x.intention, 'prep_notes', x.prep_notes,
    'status', x.status, 'itinerary', x.itinerary, 'checklist', x.checklist, 'companions', x.companions,
    'bookings', x.bookings,
    'created_at', x.created_at, 'updated_at', x.updated_at, 'deleted_at', x.deleted_at);
$$;

-- An older app sends no `bookings` key: that means "unchanged", never "remove them all".
create or replace function private.expedition_matches(x public.expeditions, p jsonb)
returns boolean language sql stable set search_path = '' as $$
  select x.title = p ->> 'title'
     and x.description is not distinct from p ->> 'description'
     and x.region_name is not distinct from p ->> 'region_name'
     and x.start_date is not distinct from (p ->> 'start_date')::date
     and x.end_date is not distinct from (p ->> 'end_date')::date
     and x.budget_amount is not distinct from (p ->> 'budget_amount')::numeric
     and x.budget_currency is not distinct from p ->> 'budget_currency'
     and x.intention is not distinct from p ->> 'intention'
     and x.prep_notes is not distinct from p ->> 'prep_notes'
     and x.status::text = coalesce(p ->> 'status', 'planning')
     and x.itinerary = coalesce(p -> 'itinerary', '[]')
     and x.checklist = coalesce(p -> 'checklist', '[]')
     and x.companions = coalesce(p -> 'companions', '[]')
     and x.bookings = coalesce(p -> 'bookings', x.bookings)
     and x.deleted_at is null;
$$;

create or replace function public.sync_push_expeditions(items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb; v_id uuid; v_op text; v_base timestamptz; p jsonb;
  cur public.expeditions; v_found boolean; results jsonb := '[]'::jsonb; res jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then
    raise exception 'Send between 0 and 500 items per call.' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    begin
      v_id := (item ->> 'id')::uuid; v_op := item ->> 'op';
      v_base := (item ->> 'base_updated_at')::timestamptz; p := coalesce(item -> 'payload', '{}'::jsonb);
      select * into cur from public.expeditions where id = v_id;
      v_found := found;
      if v_op = 'upsert' then
        if (p ->> 'id')::uuid is distinct from v_id then
          raise exception 'Payload id does not match item id.' using errcode = '22023';
        end if;
        if not v_found then
          insert into public.expeditions (id, title, description, region_name, start_date, end_date,
            budget_amount, budget_currency, intention, prep_notes, status, itinerary, checklist, companions,
            bookings)
          values (v_id, p ->> 'title', p ->> 'description', p ->> 'region_name', (p ->> 'start_date')::date,
            (p ->> 'end_date')::date, (p ->> 'budget_amount')::numeric, p ->> 'budget_currency',
            p ->> 'intention', p ->> 'prep_notes', coalesce(p ->> 'status', 'planning')::public.expedition_status,
            coalesce(p -> 'itinerary', '[]'), coalesce(p -> 'checklist', '[]'), coalesce(p -> 'companions', '[]'),
            coalesce(p -> 'bookings', '[]'))
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_json(cur));
        elsif v_base is null and private.expedition_matches(cur, p) then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_json(cur));
        elsif cur.updated_at is distinct from v_base or cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.expedition_json(cur));
        else
          update public.expeditions set title = p ->> 'title', description = p ->> 'description',
            region_name = p ->> 'region_name', start_date = (p ->> 'start_date')::date,
            end_date = (p ->> 'end_date')::date, budget_amount = (p ->> 'budget_amount')::numeric,
            budget_currency = p ->> 'budget_currency', intention = p ->> 'intention',
            prep_notes = p ->> 'prep_notes',
            status = coalesce(p ->> 'status', 'planning')::public.expedition_status,
            itinerary = coalesce(p -> 'itinerary', '[]'), checklist = coalesce(p -> 'checklist', '[]'),
            companions = coalesce(p -> 'companions', '[]'),
            bookings = coalesce(p -> 'bookings', bookings)
          where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_json(cur));
        end if;
      elsif v_op = 'delete' then
        if not v_found then res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', null);
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_json(cur));
        elsif cur.updated_at is distinct from v_base then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.expedition_json(cur));
        else
          update public.expeditions set deleted_at = now() where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_json(cur));
        end if;
      else
        raise exception 'Unknown op "%".', v_op using errcode = '22023';
      end if;
    exception when others then
      res := jsonb_build_object('id', item ->> 'id', 'status', 'rejected',
        'reason', case when sqlstate = '23505' then 'This id is already in use.'
                       when sqlstate = '23514' then 'Some details of this expedition are not valid.'
                       else sqlerrm end);
    end;
    results := results || jsonb_build_array(res);
  end loop;
  return results;
end $$;

-- ---------------------------------------------------------------------------
-- Ticket files: private bucket, owner-only folders
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('private-documents', 'private-documents', false, 10485760, array['application/pdf', 'image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- No update: a ticket file never changes once uploaded.
create policy private_documents_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'private-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy private_documents_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'private-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy private_documents_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'private-documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- expedition_documents
-- ---------------------------------------------------------------------------
create table public.expedition_documents (
  id            uuid primary key,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  expedition_id uuid not null references public.expeditions (id) on delete cascade,
  -- The booking inside the expedition this ticket belongs to, or null for the expedition as a whole.
  booking_id    text check (char_length(booking_id) between 1 and 64),
  file_name     text not null check (char_length(trim(file_name)) between 1 and 200),
  mime_type     text not null check (mime_type in ('application/pdf', 'image/jpeg')),
  object_path   text not null,
  bytes         integer not null check (bytes between 1 and 10485760),
  position      integer not null default 0 check (position between 0 and 99),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  -- When media-cleanup removed the file of a deleted document.
  file_removed_at timestamptz,
  check (object_path = owner_id::text || '/' || id::text
                       || case mime_type when 'application/pdf' then '.pdf' else '.jpg' end)
);
create index expedition_documents_expedition on public.expedition_documents (expedition_id, position)
  where deleted_at is null;
create index expedition_documents_sync on public.expedition_documents (owner_id, updated_at, id);
create index expedition_documents_cleanup on public.expedition_documents (deleted_at)
  where deleted_at is not null and file_removed_at is null;

create trigger expedition_documents_updated_at before update on public.expedition_documents
  for each row execute function private.set_updated_at();

alter table public.expedition_documents enable row level security;
alter table public.expedition_documents force row level security;
revoke all on table public.expedition_documents from anon, authenticated;
grant select, insert on table public.expedition_documents to authenticated;
grant update (position, deleted_at) on table public.expedition_documents to authenticated;

create policy expedition_documents_select_own on public.expedition_documents
  for select to authenticated using (owner_id = (select auth.uid()));
create policy expedition_documents_insert_own on public.expedition_documents
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.expeditions e
                where e.id = expedition_id and e.owner_id = (select auth.uid()) and e.deleted_at is null)
  );
create policy expedition_documents_update_own on public.expedition_documents
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Deleting an expedition deletes its ticket files too (so they are cleaned up).
create function private.cascade_expedition_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.expedition_documents set deleted_at = new.deleted_at
    where expedition_id = new.id and deleted_at is null;
  end if;
  return null;
end $$;
revoke all on function private.cascade_expedition_delete() from public, anon, authenticated;
create trigger expeditions_cascade_delete after update of deleted_at on public.expeditions
  for each row execute function private.cascade_expedition_delete();

-- ---------------------------------------------------------------------------
-- Sync (same contract as Moment photos: added or removed, never edited, except their order).
-- ---------------------------------------------------------------------------
create function private.expedition_document_json(d public.expedition_documents)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'expedition_id', d.expedition_id, 'booking_id', d.booking_id, 'file_name', d.file_name,
    'mime_type', d.mime_type, 'object_path', d.object_path, 'bytes', d.bytes, 'position', d.position,
    'created_at', d.created_at, 'updated_at', d.updated_at, 'deleted_at', d.deleted_at);
$$;
revoke all on function private.expedition_document_json(public.expedition_documents) from public, anon;
grant execute on function private.expedition_document_json(public.expedition_documents) to authenticated;

create function public.sync_push_expedition_documents(items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb; v_id uuid; v_op text; v_base timestamptz; p jsonb;
  cur public.expedition_documents; v_found boolean; results jsonb := '[]'::jsonb; res jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then
    raise exception 'Send between 0 and 500 items per call.' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    begin
      v_id := (item ->> 'id')::uuid; v_op := item ->> 'op';
      v_base := (item ->> 'base_updated_at')::timestamptz; p := coalesce(item -> 'payload', '{}'::jsonb);
      select * into cur from public.expedition_documents where id = v_id;
      v_found := found;
      if v_op = 'upsert' then
        if (p ->> 'id')::uuid is distinct from v_id then
          raise exception 'Payload id does not match item id.' using errcode = '22023';
        end if;
        if not v_found then
          -- The file must already be in the owner's folder: metadata never points at nothing.
          if not exists (select 1 from storage.objects o
                         where o.bucket_id = 'private-documents' and o.name = p ->> 'object_path') then
            raise exception 'The ticket file has not been uploaded yet.' using errcode = '22023';
          end if;
          insert into public.expedition_documents (id, expedition_id, booking_id, file_name, mime_type,
            object_path, bytes, position)
          values (v_id, (p ->> 'expedition_id')::uuid, p ->> 'booking_id', p ->> 'file_name', p ->> 'mime_type',
                  p ->> 'object_path', (p ->> 'bytes')::int, coalesce((p ->> 'position')::int, 0))
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_document_json(cur));
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.expedition_document_json(cur));
        elsif v_base is null or cur.updated_at = v_base or cur.position = coalesce((p ->> 'position')::int, 0) then
          -- Only the order can change, and the latest order wins: nothing worth a conflict.
          update public.expedition_documents set position = coalesce((p ->> 'position')::int, 0)
          where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_document_json(cur));
        else
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.expedition_document_json(cur));
        end if;
      elsif v_op = 'delete' then
        if not v_found then res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', null);
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_document_json(cur));
        else
          -- Deleting is always honoured: a removed ticket stays removed.
          update public.expedition_documents set deleted_at = now() where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_document_json(cur));
        end if;
      else
        raise exception 'Unknown op "%".', v_op using errcode = '22023';
      end if;
    exception when others then
      res := jsonb_build_object('id', item ->> 'id', 'status', 'rejected',
        'reason', case when sqlstate = '23505' then 'This id is already in use.'
                       when sqlstate = '23514' then 'Some details of this ticket file are not valid.'
                       when sqlstate = '42501' then 'That expedition is not yours, or no longer exists.'
                       else sqlerrm end);
    end;
    results := results || jsonb_build_array(res);
  end loop;
  return results;
end $$;

create function public.sync_pull_expedition_documents(
  since_updated_at timestamptz default null, since_id uuid default null, max_rows integer default 200)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(private.expedition_document_json(d) order by d.updated_at, d.id), '[]'::jsonb)
  from (
    select * from public.expedition_documents
    where owner_id = (select auth.uid())
      and (since_updated_at is null
           or (updated_at, id) > (since_updated_at, coalesce(since_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by updated_at, id
    limit least(greatest(coalesce(max_rows, 200), 1), 500)
  ) d;
$$;

revoke all on function public.sync_push_expedition_documents(jsonb) from public, anon;
revoke all on function public.sync_pull_expedition_documents(timestamptz, uuid, integer) from public, anon;
grant execute on function public.sync_push_expedition_documents(jsonb) to authenticated;
grant execute on function public.sync_pull_expedition_documents(timestamptz, uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- File cleanup: deleted ticket files join the work list.
-- ---------------------------------------------------------------------------
create or replace function public.media_cleanup_work(max_items integer default 200)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.object_path))
      from (select id, object_path from public.moment_photos
            where deleted_at is not null and file_removed_at is null
            order by deleted_at limit max_items) p), '[]'::jsonb),
    'stories', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'path', s.author_id::text || '/' || s.id::text || '.jpg'))
      from (select id, author_id from public.social_stories
            where has_photo and media_removed_at is null
              and (deleted_at is not null or expires_at <= now())
            order by expires_at limit max_items) s), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'path', d.object_path))
      from (select id, object_path from public.expedition_documents
            where deleted_at is not null and file_removed_at is null
            order by deleted_at limit max_items) d), '[]'::jsonb),
    'folders', coalesce((
      select jsonb_agg(f.owner_id) from (select owner_id from private.media_cleanup_folders
                                         order by queued_at limit 20) f), '[]'::jsonb));
$$;

drop function public.media_cleanup_done(uuid[], uuid[], uuid[]);
create function public.media_cleanup_done(photo_ids uuid[], folder_owner_ids uuid[],
  story_ids uuid[] default '{}', document_ids uuid[] default '{}')
returns void language sql security definer set search_path = '' as $$
  update public.moment_photos set file_removed_at = now()
  where id = any (photo_ids) and deleted_at is not null and file_removed_at is null;
  update public.social_stories set media_removed_at = now()
  where id = any (story_ids) and media_removed_at is null;
  update public.expedition_documents set file_removed_at = now()
  where id = any (document_ids) and deleted_at is not null and file_removed_at is null;
  delete from private.media_cleanup_folders where owner_id = any (folder_owner_ids);
$$;
revoke all on function public.media_cleanup_work(integer) from public, anon, authenticated;
revoke all on function public.media_cleanup_done(uuid[], uuid[], uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.media_cleanup_work(integer) to service_role;
grant execute on function public.media_cleanup_done(uuid[], uuid[], uuid[], uuid[]) to service_role;

-- ---------------------------------------------------------------------------
-- Export: list ticket files (bookings are already inside each expedition).
-- ---------------------------------------------------------------------------
alter function public.export_my_data() rename to export_my_data_5a;
alter function public.export_my_data_5a() set schema private;
revoke all on function private.export_my_data_5a() from public, anon;
grant execute on function private.export_my_data_5a() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_5a() || jsonb_build_object(
    'expedition_documents', coalesce((
      select jsonb_agg(private.expedition_document_json(d) - 'deleted_at'
                       order by d.expedition_id, d.position, d.id)
      from public.expedition_documents d
      where d.owner_id = (select auth.uid()) and d.deleted_at is null
    ), '[]'::jsonb));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
