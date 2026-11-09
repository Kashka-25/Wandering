-- Wandering — recorded journeys (Phase 3a; PRODUCT_SPEC J-1, J-4; ADR 0008, ADR 0015).
-- A journey is recorded on the phone. Only a finished, saved journey is uploaded: one owner-only row
-- with its simplified path and totals. Raw GPS points stay on the phone in 3a; their upload, with the
-- 365-day retention in DATABASE_SCHEMA §3, arrives with background recording in 3b.

create type public.journey_status as enum ('recording', 'paused', 'pending_review', 'saved', 'discarded');
create type public.journey_source as enum ('manual', 'active_tracking', 'automatic');

-- The simplified path: [[lng, lat], ...], up to 5,000 points.
create function private.valid_journey_path(path jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare pt jsonb;
begin
  if jsonb_typeof(path) <> 'array' or jsonb_array_length(path) > 5000 then return false; end if;
  for pt in select * from jsonb_array_elements(path) loop
    if jsonb_typeof(pt) <> 'array' or jsonb_array_length(pt) <> 2
       or jsonb_typeof(pt -> 0) <> 'number' or jsonb_typeof(pt -> 1) <> 'number'
       or abs((pt ->> 0)::float8) > 180 or abs((pt ->> 1)::float8) > 90 then
      return false;
    end if;
  end loop;
  return true;
end $$;

create function private.journey_line(path jsonb)
returns extensions.geography language sql immutable set search_path = '' as $$
  select case when jsonb_array_length(path) < 2 then null else (
    select extensions.st_setsrid(
             extensions.st_makeline(array_agg(
               extensions.st_makepoint((pt ->> 0)::float8, (pt ->> 1)::float8) order by n)),
             4326)::extensions.geography
    from jsonb_array_elements(path) with ordinality as t (pt, n))
  end;
$$;

-- True when the planned route belongs to someone else (same rule as route links, ADR 0014).
create function private.route_belongs_to_other(route uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select route is not null and exists (
    select 1 from public.routes r where r.id = route and r.owner_id is distinct from (select auth.uid()));
$$;
revoke all on function private.route_belongs_to_other(uuid) from public, anon;
grant execute on function private.route_belongs_to_other(uuid) to authenticated;

create table public.journeys (
  id               uuid primary key,
  owner_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  expedition_id    uuid,
  planned_route_id uuid,
  title            text not null check (char_length(trim(title)) between 1 and 200),
  notes            text check (char_length(notes) <= 5000),
  travel_mode      public.route_travel_mode not null default 'walk',
  source           public.journey_source not null default 'manual',
  -- Only finished journeys reach the server; recording and pending review stay on the phone.
  status           public.journey_status not null default 'saved' check (status = 'saved'),
  started_at       timestamptz not null,
  ended_at         timestamptz not null,
  distance_m       double precision not null default 0 check (distance_m >= 0 and distance_m < 4e7),
  moving_s         integer not null default 0 check (moving_s >= 0),
  path             jsonb not null default '[]' check (private.valid_journey_path(path)),
  path_simplified  extensions.geography(LineString, 4326) generated always as (private.journey_line(path)) stored,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  check (ended_at >= started_at),
  check (moving_s <= extract(epoch from (ended_at - started_at)) + 1)
);
create index journeys_owner on public.journeys (owner_id, started_at desc) where deleted_at is null;
create index journeys_sync on public.journeys (owner_id, updated_at, id);

create trigger journeys_updated_at before update on public.journeys
  for each row execute function private.set_updated_at();

alter table public.journeys enable row level security;
alter table public.journeys force row level security;
revoke all on table public.journeys from anon, authenticated;
grant select, insert on table public.journeys to authenticated;
grant update (expedition_id, planned_route_id, title, notes, travel_mode, deleted_at) on table public.journeys to authenticated;

create policy journeys_select_own on public.journeys
  for select to authenticated using (owner_id = (select auth.uid()));
create policy journeys_insert_own on public.journeys
  for insert to authenticated
  with check (owner_id = (select auth.uid())
              and not private.expedition_belongs_to_other(expedition_id)
              and not private.route_belongs_to_other(planned_route_id));
create policy journeys_update_own on public.journeys
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
              and not private.expedition_belongs_to_other(expedition_id)
              and not private.route_belongs_to_other(planned_route_id));

-- ---------------------------------------------------------------------------
-- Sync (same contract as the other tables). The recorded track itself (times, totals, path) is
-- fixed once saved; title, notes, travel mode and links can be edited.
-- ---------------------------------------------------------------------------
create function private.journey_json(x public.journeys)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', x.id, 'expedition_id', x.expedition_id, 'planned_route_id', x.planned_route_id,
    'title', x.title, 'notes', x.notes, 'travel_mode', x.travel_mode, 'source', x.source,
    'status', x.status, 'started_at', x.started_at, 'ended_at', x.ended_at,
    'distance_m', x.distance_m, 'moving_s', x.moving_s, 'path', x.path,
    'created_at', x.created_at, 'updated_at', x.updated_at, 'deleted_at', x.deleted_at);
$$;

create function private.journey_matches(x public.journeys, p jsonb)
returns boolean language sql stable set search_path = '' as $$
  select x.title = p ->> 'title'
     and x.notes is not distinct from p ->> 'notes'
     and x.travel_mode::text = coalesce(p ->> 'travel_mode', 'walk')
     and x.expedition_id is not distinct from (p ->> 'expedition_id')::uuid
     and x.planned_route_id is not distinct from (p ->> 'planned_route_id')::uuid
     and x.started_at = (p ->> 'started_at')::timestamptz
     and x.ended_at = (p ->> 'ended_at')::timestamptz
     and x.deleted_at is null;
$$;

revoke all on function private.journey_json(public.journeys) from public, anon;
revoke all on function private.journey_matches(public.journeys, jsonb) from public, anon;
grant execute on function private.journey_json(public.journeys) to authenticated;
grant execute on function private.journey_matches(public.journeys, jsonb) to authenticated;

create function public.sync_push_journeys(items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb; v_id uuid; v_op text; v_base timestamptz; p jsonb;
  cur public.journeys; v_found boolean; results jsonb := '[]'::jsonb; res jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then
    raise exception 'Send between 0 and 500 items per call.' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    begin
      v_id := (item ->> 'id')::uuid; v_op := item ->> 'op';
      v_base := (item ->> 'base_updated_at')::timestamptz; p := coalesce(item -> 'payload', '{}'::jsonb);
      select * into cur from public.journeys where id = v_id;
      v_found := found;
      if v_op = 'upsert' then
        if (p ->> 'id')::uuid is distinct from v_id then
          raise exception 'Payload id does not match item id.' using errcode = '22023';
        end if;
        if not v_found then
          insert into public.journeys (id, expedition_id, planned_route_id, title, notes, travel_mode, source,
            status, started_at, ended_at, distance_m, moving_s, path)
          values (v_id, (p ->> 'expedition_id')::uuid, (p ->> 'planned_route_id')::uuid, p ->> 'title',
            p ->> 'notes', coalesce(p ->> 'travel_mode', 'walk')::public.route_travel_mode,
            coalesce(p ->> 'source', 'manual')::public.journey_source,
            coalesce(p ->> 'status', 'saved')::public.journey_status,
            (p ->> 'started_at')::timestamptz, (p ->> 'ended_at')::timestamptz,
            coalesce((p ->> 'distance_m')::float8, 0), coalesce((p ->> 'moving_s')::integer, 0),
            coalesce(p -> 'path', '[]'))
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.journey_json(cur));
        elsif v_base is null and private.journey_matches(cur, p) then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.journey_json(cur));
        elsif cur.updated_at is distinct from v_base or cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.journey_json(cur));
        else
          -- The recording is fixed; only the description and links change.
          update public.journeys set title = p ->> 'title', notes = p ->> 'notes',
            travel_mode = coalesce(p ->> 'travel_mode', 'walk')::public.route_travel_mode,
            expedition_id = (p ->> 'expedition_id')::uuid, planned_route_id = (p ->> 'planned_route_id')::uuid
          where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.journey_json(cur));
        end if;
      elsif v_op = 'delete' then
        if not v_found then res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', null);
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.journey_json(cur));
        elsif cur.updated_at is distinct from v_base then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.journey_json(cur));
        else
          update public.journeys set deleted_at = now() where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.journey_json(cur));
        end if;
      else
        raise exception 'Unknown op "%".', v_op using errcode = '22023';
      end if;
    exception when others then
      res := jsonb_build_object('id', item ->> 'id', 'status', 'rejected',
        'reason', case when sqlstate = '23505' then 'This id is already in use.'
                       when sqlstate = '23514' then 'Some details of this journey are not valid.'
                       when sqlstate = '42501' then 'This journey points at something that isn''t yours.'
                       else sqlerrm end);
    end;
    results := results || jsonb_build_array(res);
  end loop;
  return results;
end $$;

create function public.sync_pull_journeys(
  since_updated_at timestamptz default null, since_id uuid default null, max_rows integer default 200)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(private.journey_json(x) order by x.updated_at, x.id), '[]'::jsonb)
  from (
    select * from public.journeys
    where owner_id = (select auth.uid())
      and (since_updated_at is null
           or (updated_at, id) > (since_updated_at, coalesce(since_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by updated_at, id
    limit least(greatest(coalesce(max_rows, 200), 1), 500)
  ) x;
$$;

revoke all on function public.sync_push_journeys(jsonb) from public, anon;
revoke all on function public.sync_pull_journeys(timestamptz, uuid, integer) from public, anon;
grant execute on function public.sync_push_journeys(jsonb) to authenticated;
grant execute on function public.sync_pull_journeys(timestamptz, uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Export: journeys join the JSON export.
-- ---------------------------------------------------------------------------
alter function public.export_my_data() rename to export_my_data_2f;
alter function public.export_my_data_2f() set schema private;
revoke all on function private.export_my_data_2f() from public, anon;
grant execute on function private.export_my_data_2f() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_2f() || jsonb_build_object(
    'journeys', coalesce((
      select jsonb_agg(private.journey_json(x) - 'deleted_at' order by x.started_at, x.id)
      from public.journeys x
      where x.owner_id = (select auth.uid()) and x.deleted_at is null
    ), '[]'::jsonb));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
