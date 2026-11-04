-- Wandering — Destinations domain (first synced table) and the sync RPCs.
-- Owner-only, always (PRIVACY_MODEL §1). ADR 0005, ADR 0010, ADR 0012.

create type public.destination_status as enum ('saved', 'wishlist', 'planned', 'in_progress', 'visited');

create table public.destinations (
  id          uuid primary key,                 -- generated on the device (UUIDv7)
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 200),
  location    extensions.geography(Point, 4326) not null,
  place_ref   jsonb,
  description text check (char_length(description) <= 5000),
  intention   text check (char_length(intention) <= 2000),
  notes       text check (char_length(notes) <= 20000),
  status      public.destination_status not null default 'wishlist',
  tags        text[] not null default '{}' check (cardinality(tags) <= 50),
  est_start   date,
  est_end     date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  check (est_start is null or est_end is null or est_end >= est_start)
);

create index destinations_owner_status on public.destinations (owner_id, status) where deleted_at is null;
create index destinations_location on public.destinations using gist (location);
create index destinations_sync on public.destinations (owner_id, updated_at, id);

create trigger destinations_updated_at before update on public.destinations
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Lifecycle rules. They MUST match packages/domain/src/destinationStatus.ts.
-- A Vitest test (packages/domain/src/sqlMirror.test.ts) reads the block
-- between the markers below and compares it with the domain table.
-- ---------------------------------------------------------------------------
create function private.destination_transition_allowed(f public.destination_status, t public.destination_status)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (f::text, t::text) in (
    -- transitions:begin
    ('saved', 'wishlist'), ('saved', 'planned'), ('saved', 'in_progress'), ('saved', 'visited'),
    ('wishlist', 'planned'), ('wishlist', 'in_progress'), ('wishlist', 'visited'), ('wishlist', 'saved'),
    ('planned', 'in_progress'), ('planned', 'visited'), ('planned', 'wishlist'), ('planned', 'saved'),
    ('in_progress', 'visited'), ('in_progress', 'planned'), ('in_progress', 'saved'),
    ('visited', 'planned'), ('visited', 'in_progress'), ('visited', 'saved')
    -- transitions:end
  );
$$;

create function private.check_destination_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status
     and not private.destination_transition_allowed(old.status, new.status) then
    raise exception 'Cannot move a destination from "%" to "%".', old.status, new.status
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger destinations_status_transition before update of status on public.destinations
  for each row execute function private.check_destination_transition();

revoke all on function private.destination_transition_allowed(public.destination_status, public.destination_status) from public, anon;
grant execute on function private.destination_transition_allowed(public.destination_status, public.destination_status) to authenticated;
revoke all on function private.check_destination_transition() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS: owner only. There is no delete grant: deletion is a soft delete
-- through the sync RPC, so other devices learn about it.
-- ---------------------------------------------------------------------------
alter table public.destinations enable row level security;
alter table public.destinations force row level security;

revoke all on table public.destinations from anon, authenticated;
grant select, insert on table public.destinations to authenticated;
grant update (name, location, place_ref, description, intention, notes, status, tags, est_start, est_end, deleted_at)
  on table public.destinations to authenticated;

create policy destinations_select_own on public.destinations
  for select to authenticated using (owner_id = (select auth.uid()));
create policy destinations_insert_own on public.destinations
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy destinations_update_own on public.destinations
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Wire format shared with packages/local-data (DestinationPayload + metadata).
-- ---------------------------------------------------------------------------
create function private.destination_json(d public.destinations)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', d.id,
    'name', d.name,
    'lat', extensions.st_y(d.location::extensions.geometry),
    'lng', extensions.st_x(d.location::extensions.geometry),
    'place_ref', d.place_ref,
    'description', d.description,
    'intention', d.intention,
    'notes', d.notes,
    'status', d.status,
    'tags', to_jsonb(d.tags),
    'est_start', d.est_start,
    'est_end', d.est_end,
    'created_at', d.created_at,
    'updated_at', d.updated_at,
    'deleted_at', d.deleted_at
  );
$$;
revoke all on function private.destination_json(public.destinations) from public, anon;
grant execute on function private.destination_json(public.destinations) to authenticated;

-- True when the stored row already holds exactly this payload (makes a retried upload idempotent).
create function private.destination_matches(d public.destinations, p jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select d.name = p ->> 'name'
     and extensions.st_y(d.location::extensions.geometry) = (p ->> 'lat')::float8
     and extensions.st_x(d.location::extensions.geometry) = (p ->> 'lng')::float8
     and d.place_ref is not distinct from nullif(p -> 'place_ref', 'null'::jsonb)
     and d.description is not distinct from p ->> 'description'
     and d.intention is not distinct from p ->> 'intention'
     and d.notes is not distinct from p ->> 'notes'
     and d.status::text = p ->> 'status'
     and to_jsonb(d.tags) = coalesce(p -> 'tags', '[]'::jsonb)
     and d.est_start is not distinct from (p ->> 'est_start')::date
     and d.est_end is not distinct from (p ->> 'est_end')::date
     and d.deleted_at is null;
$$;
revoke all on function private.destination_matches(public.destinations, jsonb) from public, anon;
grant execute on function private.destination_matches(public.destinations, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- sync_push_destinations(items): applies queued device changes.
-- SECURITY INVOKER, so every read and write goes through the caller's RLS.
-- Per item: { op: 'upsert'|'delete', id, base_updated_at, payload }.
-- Returns [{ id, status: 'ok'|'conflict'|'rejected', row?, reason? }].
-- Each item runs in its own subtransaction: one bad row never blocks the rest.
-- ---------------------------------------------------------------------------
create function public.sync_push_destinations(items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me       uuid := auth.uid();
  item     jsonb;
  v_id     uuid;
  v_op     text;
  v_base   timestamptz;
  p        jsonb;
  cur      public.destinations;
  v_found  boolean;
  results  jsonb := '[]'::jsonb;
  res      jsonb;
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then
    raise exception 'Send between 0 and 500 items per call.' using errcode = '22023';
  end if;

  for item in select * from jsonb_array_elements(items) loop
    begin
      v_id   := (item ->> 'id')::uuid;
      v_op   := item ->> 'op';
      v_base := (item ->> 'base_updated_at')::timestamptz;
      p      := coalesce(item -> 'payload', '{}'::jsonb);

      select * into cur from public.destinations where id = v_id;  -- RLS: own rows only
      v_found := found;

      if v_op = 'upsert' then
        if (p ->> 'id')::uuid is distinct from v_id then
          raise exception 'Payload id does not match item id.' using errcode = '22023';
        end if;
        if not v_found then
          insert into public.destinations (id, name, location, place_ref, description, intention, notes,
                                           status, tags, est_start, est_end)
          values (
            v_id, p ->> 'name',
            extensions.st_setsrid(extensions.st_makepoint((p ->> 'lng')::float8, (p ->> 'lat')::float8), 4326)::extensions.geography,
            nullif(p -> 'place_ref', 'null'::jsonb), p ->> 'description', p ->> 'intention', p ->> 'notes',
            (p ->> 'status')::public.destination_status,
            coalesce(array(select jsonb_array_elements_text(p -> 'tags')), '{}'),
            (p ->> 'est_start')::date, (p ->> 'est_end')::date
          )
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.destination_json(cur));
        elsif v_base is null and private.destination_matches(cur, p) then
          -- A retry after a lost reply: already applied.
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.destination_json(cur));
        elsif cur.updated_at is distinct from v_base or cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.destination_json(cur));
        else
          update public.destinations set
            name = p ->> 'name',
            location = extensions.st_setsrid(extensions.st_makepoint((p ->> 'lng')::float8, (p ->> 'lat')::float8), 4326)::extensions.geography,
            place_ref = nullif(p -> 'place_ref', 'null'::jsonb),
            description = p ->> 'description',
            intention = p ->> 'intention',
            notes = p ->> 'notes',
            status = (p ->> 'status')::public.destination_status,
            tags = coalesce(array(select jsonb_array_elements_text(p -> 'tags')), '{}'),
            est_start = (p ->> 'est_start')::date,
            est_end = (p ->> 'est_end')::date
          where id = v_id
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.destination_json(cur));
        end if;

      elsif v_op = 'delete' then
        if not v_found then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', null);
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.destination_json(cur));
        elsif cur.updated_at is distinct from v_base then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.destination_json(cur));
        else
          update public.destinations set deleted_at = now() where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.destination_json(cur));
        end if;

      else
        raise exception 'Unknown op "%".', v_op using errcode = '22023';
      end if;

    exception when others then
      -- Includes another user's id colliding with ours: the RLS-hidden row makes the insert fail
      -- on the primary key, and the message reveals nothing about that row.
      res := jsonb_build_object(
        'id', item ->> 'id',
        'status', 'rejected',
        'reason', case when sqlstate = '23505' then 'This id is already in use.' else sqlerrm end
      );
    end;
    results := results || jsonb_build_array(res);
  end loop;

  return results;
end;
$$;

-- ---------------------------------------------------------------------------
-- sync_pull_destinations: the caller's rows (tombstones included) changed after
-- the (updated_at, id) cursor, in cursor order. RLS limits rows to the owner.
-- ---------------------------------------------------------------------------
create function public.sync_pull_destinations(
  since_updated_at timestamptz default null,
  since_id uuid default null,
  max_rows integer default 200
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(private.destination_json(d) order by d.updated_at, d.id), '[]'::jsonb)
  from (
    select * from public.destinations
    where owner_id = (select auth.uid())
      and (since_updated_at is null
           or (updated_at, id) > (since_updated_at, coalesce(since_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by updated_at, id
    limit least(greatest(coalesce(max_rows, 200), 1), 500)
  ) d;
$$;

revoke all on function public.sync_push_destinations(jsonb) from public, anon;
revoke all on function public.sync_pull_destinations(timestamptz, uuid, integer) from public, anon;
grant execute on function public.sync_push_destinations(jsonb) to authenticated;
grant execute on function public.sync_pull_destinations(timestamptz, uuid, integer) to authenticated;
