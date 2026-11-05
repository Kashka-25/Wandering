-- Wandering — Moments and visits (Phase 2c; ADR 0006, ADR 0010; PRODUCT_SPEC M-1..M-3, D-5).
--
-- Moments are private memories. There is NO visibility column, and there never will be: sharing
-- creates a separate Story record (ADR 0006). Visits record each time someone was at a place, so
-- revisits add history instead of overwriting it.
--
-- Both tables sync like destinations (ADR 0012): device-generated UUIDv7 ids, push with a
-- version check, keyset pull with tombstones, owner-only RLS, SECURITY INVOKER RPCs.

-- ---------------------------------------------------------------------------
-- destination_visits
-- ---------------------------------------------------------------------------
create table public.destination_visits (
  id             uuid primary key,
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  destination_id uuid not null references public.destinations (id) on delete cascade,
  arrived_at     timestamptz not null,
  left_at        timestamptz,
  notes          text check (char_length(notes) <= 5000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  check (left_at is null or left_at >= arrived_at)
);
create index destination_visits_destination on public.destination_visits (destination_id, arrived_at);
create index destination_visits_sync on public.destination_visits (owner_id, updated_at, id);

create trigger destination_visits_updated_at before update on public.destination_visits
  for each row execute function private.set_updated_at();

alter table public.destination_visits enable row level security;
alter table public.destination_visits force row level security;
revoke all on table public.destination_visits from anon, authenticated;
grant select, insert on table public.destination_visits to authenticated;
grant update (arrived_at, left_at, notes, deleted_at) on table public.destination_visits to authenticated;

create policy destination_visits_select_own on public.destination_visits
  for select to authenticated using (owner_id = (select auth.uid()));
-- A visit may only point at one of the owner's own places.
create policy destination_visits_insert_own on public.destination_visits
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.destinations d
                where d.id = destination_id and d.owner_id = (select auth.uid()))
  );
create policy destination_visits_update_own on public.destination_visits
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- moments
-- ---------------------------------------------------------------------------
create table public.moments (
  id             uuid primary key,
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title          text check (char_length(title) <= 200),
  body           text check (char_length(body) <= 20000),
  location       extensions.geography(Point, 4326),
  place_name     text check (char_length(place_name) <= 200),
  occurred_at    timestamptz not null,
  tags           text[] not null default '{}' check (cardinality(tags) <= 50),
  destination_id uuid references public.destinations (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  search         tsvector generated always as (
                   to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(body, ''))
                 ) stored,
  check (coalesce(char_length(trim(title)), 0) + coalesce(char_length(trim(body)), 0) > 0)
);
create index moments_owner_time on public.moments (owner_id, occurred_at desc) where deleted_at is null;
create index moments_sync on public.moments (owner_id, updated_at, id);
create index moments_search on public.moments using gin (search);
create index moments_tags on public.moments using gin (tags);

create trigger moments_updated_at before update on public.moments
  for each row execute function private.set_updated_at();

alter table public.moments enable row level security;
alter table public.moments force row level security;
revoke all on table public.moments from anon, authenticated;
grant select, insert on table public.moments to authenticated;
grant update (title, body, location, place_name, occurred_at, tags, destination_id, deleted_at)
  on table public.moments to authenticated;

create policy moments_select_own on public.moments
  for select to authenticated using (owner_id = (select auth.uid()));
create policy moments_insert_own on public.moments
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (destination_id is null or exists (select 1 from public.destinations d
          where d.id = destination_id and d.owner_id = (select auth.uid())))
  );
create policy moments_update_own on public.moments
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and (destination_id is null or exists (select 1 from public.destinations d
          where d.id = destination_id and d.owner_id = (select auth.uid())))
  );

-- ---------------------------------------------------------------------------
-- Wire format (shared with packages/local-data).
-- ---------------------------------------------------------------------------
create function private.visit_json(v public.destination_visits)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', v.id, 'destination_id', v.destination_id, 'arrived_at', v.arrived_at, 'left_at', v.left_at,
    'notes', v.notes, 'created_at', v.created_at, 'updated_at', v.updated_at, 'deleted_at', v.deleted_at);
$$;

create function private.moment_json(m public.moments)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'title', m.title, 'body', m.body,
    'lat', case when m.location is null then null else extensions.st_y(m.location::extensions.geometry) end,
    'lng', case when m.location is null then null else extensions.st_x(m.location::extensions.geometry) end,
    'place_name', m.place_name, 'occurred_at', m.occurred_at, 'tags', to_jsonb(m.tags),
    'destination_id', m.destination_id,
    'created_at', m.created_at, 'updated_at', m.updated_at, 'deleted_at', m.deleted_at);
$$;

-- Same values as the payload? Makes a retried upload after a lost reply idempotent.
create function private.visit_matches(v public.destination_visits, p jsonb)
returns boolean language sql stable set search_path = '' as $$
  select v.destination_id = (p ->> 'destination_id')::uuid
     and v.arrived_at = (p ->> 'arrived_at')::timestamptz
     and v.left_at is not distinct from (p ->> 'left_at')::timestamptz
     and v.notes is not distinct from p ->> 'notes'
     and v.deleted_at is null;
$$;

create function private.moment_matches(m public.moments, p jsonb)
returns boolean language sql stable set search_path = '' as $$
  select m.title is not distinct from p ->> 'title'
     and m.body is not distinct from p ->> 'body'
     and (case when m.location is null then null else extensions.st_y(m.location::extensions.geometry) end)
           is not distinct from (p ->> 'lat')::float8
     and (case when m.location is null then null else extensions.st_x(m.location::extensions.geometry) end)
           is not distinct from (p ->> 'lng')::float8
     and m.place_name is not distinct from p ->> 'place_name'
     and m.occurred_at = (p ->> 'occurred_at')::timestamptz
     and to_jsonb(m.tags) = coalesce(p -> 'tags', '[]'::jsonb)
     and m.destination_id is not distinct from (p ->> 'destination_id')::uuid
     and m.deleted_at is null;
$$;

create function private.moment_point(p jsonb)
returns extensions.geography language sql immutable set search_path = '' as $$
  select case when p ->> 'lat' is null or p ->> 'lng' is null then null
         else extensions.st_setsrid(extensions.st_makepoint((p ->> 'lng')::float8, (p ->> 'lat')::float8), 4326)::extensions.geography
         end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'private.visit_json(public.destination_visits)', 'private.moment_json(public.moments)',
    'private.visit_matches(public.destination_visits, jsonb)', 'private.moment_matches(public.moments, jsonb)',
    'private.moment_point(jsonb)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Push RPCs. Same contract as sync_push_destinations: per item
-- { op, id, base_updated_at, payload } -> { id, status: ok|conflict|rejected, row?, reason? }.
-- ---------------------------------------------------------------------------
create function public.sync_push_destination_visits(items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb; v_id uuid; v_op text; v_base timestamptz; p jsonb;
  cur public.destination_visits; v_found boolean; results jsonb := '[]'::jsonb; res jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then
    raise exception 'Send between 0 and 500 items per call.' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    begin
      v_id := (item ->> 'id')::uuid; v_op := item ->> 'op';
      v_base := (item ->> 'base_updated_at')::timestamptz; p := coalesce(item -> 'payload', '{}'::jsonb);
      select * into cur from public.destination_visits where id = v_id;
      v_found := found;
      if v_op = 'upsert' then
        if (p ->> 'id')::uuid is distinct from v_id then
          raise exception 'Payload id does not match item id.' using errcode = '22023';
        end if;
        if not v_found then
          insert into public.destination_visits (id, destination_id, arrived_at, left_at, notes)
          values (v_id, (p ->> 'destination_id')::uuid, (p ->> 'arrived_at')::timestamptz,
                  (p ->> 'left_at')::timestamptz, p ->> 'notes')
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.visit_json(cur));
        elsif v_base is null and private.visit_matches(cur, p) then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.visit_json(cur));
        elsif cur.updated_at is distinct from v_base or cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.visit_json(cur));
        else
          if (p ->> 'destination_id')::uuid is distinct from cur.destination_id then
            raise exception 'A visit cannot move to another place.' using errcode = '22023';
          end if;
          update public.destination_visits set arrived_at = (p ->> 'arrived_at')::timestamptz,
            left_at = (p ->> 'left_at')::timestamptz, notes = p ->> 'notes'
          where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.visit_json(cur));
        end if;
      elsif v_op = 'delete' then
        if not v_found then res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', null);
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.visit_json(cur));
        elsif cur.updated_at is distinct from v_base then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.visit_json(cur));
        else
          update public.destination_visits set deleted_at = now() where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.visit_json(cur));
        end if;
      else
        raise exception 'Unknown op "%".', v_op using errcode = '22023';
      end if;
    exception when others then
      res := jsonb_build_object('id', item ->> 'id', 'status', 'rejected',
        'reason', case when sqlstate = '23505' then 'This id is already in use.'
                       when sqlstate = '42501' then 'That place is not yours, or no longer exists.'
                       else sqlerrm end);
    end;
    results := results || jsonb_build_array(res);
  end loop;
  return results;
end $$;

create function public.sync_push_moments(items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb; v_id uuid; v_op text; v_base timestamptz; p jsonb;
  cur public.moments; v_found boolean; results jsonb := '[]'::jsonb; res jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then
    raise exception 'Send between 0 and 500 items per call.' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    begin
      v_id := (item ->> 'id')::uuid; v_op := item ->> 'op';
      v_base := (item ->> 'base_updated_at')::timestamptz; p := coalesce(item -> 'payload', '{}'::jsonb);
      select * into cur from public.moments where id = v_id;
      v_found := found;
      if v_op = 'upsert' then
        if (p ->> 'id')::uuid is distinct from v_id then
          raise exception 'Payload id does not match item id.' using errcode = '22023';
        end if;
        if not v_found then
          insert into public.moments (id, title, body, location, place_name, occurred_at, tags, destination_id)
          values (v_id, p ->> 'title', p ->> 'body', private.moment_point(p), p ->> 'place_name',
                  (p ->> 'occurred_at')::timestamptz,
                  coalesce(array(select jsonb_array_elements_text(p -> 'tags')), '{}'),
                  (p ->> 'destination_id')::uuid)
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.moment_json(cur));
        elsif v_base is null and private.moment_matches(cur, p) then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.moment_json(cur));
        elsif cur.updated_at is distinct from v_base or cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.moment_json(cur));
        else
          update public.moments set title = p ->> 'title', body = p ->> 'body',
            location = private.moment_point(p), place_name = p ->> 'place_name',
            occurred_at = (p ->> 'occurred_at')::timestamptz,
            tags = coalesce(array(select jsonb_array_elements_text(p -> 'tags')), '{}'),
            destination_id = (p ->> 'destination_id')::uuid
          where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.moment_json(cur));
        end if;
      elsif v_op = 'delete' then
        if not v_found then res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', null);
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.moment_json(cur));
        elsif cur.updated_at is distinct from v_base then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.moment_json(cur));
        else
          update public.moments set deleted_at = now() where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.moment_json(cur));
        end if;
      else
        raise exception 'Unknown op "%".', v_op using errcode = '22023';
      end if;
    exception when others then
      res := jsonb_build_object('id', item ->> 'id', 'status', 'rejected',
        'reason', case when sqlstate = '23505' then 'This id is already in use.'
                       when sqlstate = '42501' then 'That place is not yours, or no longer exists.'
                       else sqlerrm end);
    end;
    results := results || jsonb_build_array(res);
  end loop;
  return results;
end $$;

-- ---------------------------------------------------------------------------
-- Pull RPCs: the caller's rows (tombstones included) after the (updated_at, id) cursor.
-- ---------------------------------------------------------------------------
create function public.sync_pull_destination_visits(
  since_updated_at timestamptz default null, since_id uuid default null, max_rows integer default 200)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(private.visit_json(v) order by v.updated_at, v.id), '[]'::jsonb)
  from (
    select * from public.destination_visits
    where owner_id = (select auth.uid())
      and (since_updated_at is null
           or (updated_at, id) > (since_updated_at, coalesce(since_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by updated_at, id
    limit least(greatest(coalesce(max_rows, 200), 1), 500)
  ) v;
$$;

create function public.sync_pull_moments(
  since_updated_at timestamptz default null, since_id uuid default null, max_rows integer default 200)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(private.moment_json(m) order by m.updated_at, m.id), '[]'::jsonb)
  from (
    select * from public.moments
    where owner_id = (select auth.uid())
      and (since_updated_at is null
           or (updated_at, id) > (since_updated_at, coalesce(since_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by updated_at, id
    limit least(greatest(coalesce(max_rows, 200), 1), 500)
  ) m;
$$;

revoke all on function public.sync_push_destination_visits(jsonb) from public, anon;
revoke all on function public.sync_push_moments(jsonb) from public, anon;
revoke all on function public.sync_pull_destination_visits(timestamptz, uuid, integer) from public, anon;
revoke all on function public.sync_pull_moments(timestamptz, uuid, integer) from public, anon;
grant execute on function public.sync_push_destination_visits(jsonb) to authenticated;
grant execute on function public.sync_push_moments(jsonb) to authenticated;
grant execute on function public.sync_pull_destination_visits(timestamptz, uuid, integer) to authenticated;
grant execute on function public.sync_pull_moments(timestamptz, uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Export v1 gains Moments and visits.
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
    ), '[]'::jsonb)
  );
$$;
