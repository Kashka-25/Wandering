-- Wandering — planned routes (Phase 2f; PRODUCT_SPEC R-1, R-2; ADR 0014).
-- One owner-only synced row per route, with its ordered waypoints inside. The server derives the
-- line and its geodesic length from the waypoints, so they can never disagree.

create type public.route_travel_mode as enum ('walk', 'cycle', 'drive', 'transit', 'boat', 'flight');

-- Shape check for the waypoint list. Immutable, so it can back a CHECK constraint.
-- Each waypoint is { lat, lng, label?, destination_id? }.
create function private.valid_route_waypoints(waypoints jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare w jsonb;
begin
  if jsonb_typeof(waypoints) <> 'array' or jsonb_array_length(waypoints) > 100 then
    return false;
  end if;
  for w in select * from jsonb_array_elements(waypoints) loop
    if jsonb_typeof(w) <> 'object'
       or jsonb_typeof(w -> 'lat') <> 'number' or jsonb_typeof(w -> 'lng') <> 'number'
       or abs((w ->> 'lat')::float8) > 90 or abs((w ->> 'lng')::float8) > 180
       or (w ? 'label' and (jsonb_typeof(w -> 'label') <> 'string'
                            or char_length(trim(w ->> 'label')) not between 1 and 120))
       or (w ? 'destination_id' and coalesce(w ->> 'destination_id', '')
             !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
       or exists (select 1 from jsonb_object_keys(w) k where k not in ('lat', 'lng', 'label', 'destination_id')) then
      return false;
    end if;
  end loop;
  return true;
end $$;

-- The line through the waypoints in order, or null with fewer than two.
create function private.route_line(waypoints jsonb)
returns extensions.geography
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_array_length(waypoints) < 2 then null else (
    select extensions.st_setsrid(
             extensions.st_makeline(
               array_agg(extensions.st_makepoint((w ->> 'lng')::float8, (w ->> 'lat')::float8) order by n)),
             4326)::extensions.geography
    from jsonb_array_elements(waypoints) with ordinality as t (w, n))
  end;
$$;

-- True when any waypoint points at a place that belongs to someone else. A link to a place that
-- doesn't exist (removed on this phone before it ever synced) is allowed: the waypoint keeps its own
-- position and name. Security definer so it can see other people's ids; it returns only a yes/no.
create function private.route_points_at_others(waypoints jsonb)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from jsonb_array_elements(waypoints) w
    join public.destinations d on d.id = (w ->> 'destination_id')::uuid
    where w ? 'destination_id' and d.owner_id is distinct from (select auth.uid()));
$$;

-- Same rule for the expedition link.
create function private.expedition_belongs_to_other(expedition uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select expedition is not null and exists (
    select 1 from public.expeditions e
    where e.id = expedition and e.owner_id is distinct from (select auth.uid()));
$$;

revoke all on function private.route_points_at_others(jsonb) from public, anon;
revoke all on function private.expedition_belongs_to_other(uuid) from public, anon;
grant execute on function private.route_points_at_others(jsonb) to authenticated;
grant execute on function private.expedition_belongs_to_other(uuid) to authenticated;

create table public.routes (
  id            uuid primary key,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Not a foreign key: an expedition removed on the phone before it synced must not block the route.
  expedition_id uuid,
  name          text not null check (char_length(trim(name)) between 1 and 200),
  travel_mode   public.route_travel_mode not null default 'walk',
  notes         text check (char_length(notes) <= 5000),
  waypoints     jsonb not null default '[]' check (private.valid_route_waypoints(waypoints)),
  path          extensions.geography(LineString, 4326) generated always as (private.route_line(waypoints)) stored,
  -- Great-circle length on the mean-radius sphere, matching the app's own figure.
  distance_m    double precision generated always as
                  (coalesce(extensions.st_length(private.route_line(waypoints), false), 0)) stored,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index routes_owner on public.routes (owner_id, created_at) where deleted_at is null;
create index routes_expedition on public.routes (expedition_id) where deleted_at is null;
create index routes_sync on public.routes (owner_id, updated_at, id);

create trigger routes_updated_at before update on public.routes
  for each row execute function private.set_updated_at();

alter table public.routes enable row level security;
alter table public.routes force row level security;
revoke all on table public.routes from anon, authenticated;
grant select, insert on table public.routes to authenticated;
grant update (expedition_id, name, travel_mode, notes, waypoints, deleted_at) on table public.routes to authenticated;

create policy routes_select_own on public.routes
  for select to authenticated using (owner_id = (select auth.uid()));
create policy routes_insert_own on public.routes
  for insert to authenticated
  with check (owner_id = (select auth.uid())
              and not private.expedition_belongs_to_other(expedition_id)
              and not private.route_points_at_others(waypoints));
create policy routes_update_own on public.routes
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid())
              and not private.expedition_belongs_to_other(expedition_id)
              and not private.route_points_at_others(waypoints));

-- ---------------------------------------------------------------------------
-- Sync (same contract as the other tables).
-- ---------------------------------------------------------------------------
create function private.route_json(x public.routes)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', x.id, 'expedition_id', x.expedition_id, 'name', x.name, 'travel_mode', x.travel_mode,
    'notes', x.notes, 'waypoints', x.waypoints, 'distance_m', round(x.distance_m::numeric, 1),
    'created_at', x.created_at, 'updated_at', x.updated_at, 'deleted_at', x.deleted_at);
$$;

-- Same values as the payload? Makes a retried upload after a lost reply idempotent.
create function private.route_matches(x public.routes, p jsonb)
returns boolean language sql stable set search_path = '' as $$
  select x.name = p ->> 'name'
     and x.expedition_id is not distinct from (p ->> 'expedition_id')::uuid
     and x.travel_mode::text = coalesce(p ->> 'travel_mode', 'walk')
     and x.notes is not distinct from p ->> 'notes'
     and x.waypoints = coalesce(p -> 'waypoints', '[]')
     and x.deleted_at is null;
$$;

revoke all on function private.route_json(public.routes) from public, anon;
revoke all on function private.route_matches(public.routes, jsonb) from public, anon;
grant execute on function private.route_json(public.routes) to authenticated;
grant execute on function private.route_matches(public.routes, jsonb) to authenticated;

create function public.sync_push_routes(items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb; v_id uuid; v_op text; v_base timestamptz; p jsonb;
  cur public.routes; v_found boolean; results jsonb := '[]'::jsonb; res jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then
    raise exception 'Send between 0 and 500 items per call.' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    begin
      v_id := (item ->> 'id')::uuid; v_op := item ->> 'op';
      v_base := (item ->> 'base_updated_at')::timestamptz; p := coalesce(item -> 'payload', '{}'::jsonb);
      select * into cur from public.routes where id = v_id;
      v_found := found;
      if v_op = 'upsert' then
        if (p ->> 'id')::uuid is distinct from v_id then
          raise exception 'Payload id does not match item id.' using errcode = '22023';
        end if;
        if not v_found then
          insert into public.routes (id, expedition_id, name, travel_mode, notes, waypoints)
          values (v_id, (p ->> 'expedition_id')::uuid, p ->> 'name',
            coalesce(p ->> 'travel_mode', 'walk')::public.route_travel_mode, p ->> 'notes',
            coalesce(p -> 'waypoints', '[]'))
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.route_json(cur));
        elsif v_base is null and private.route_matches(cur, p) then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.route_json(cur));
        elsif cur.updated_at is distinct from v_base or cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.route_json(cur));
        else
          update public.routes set expedition_id = (p ->> 'expedition_id')::uuid, name = p ->> 'name',
            travel_mode = coalesce(p ->> 'travel_mode', 'walk')::public.route_travel_mode,
            notes = p ->> 'notes', waypoints = coalesce(p -> 'waypoints', '[]')
          where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.route_json(cur));
        end if;
      elsif v_op = 'delete' then
        if not v_found then res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', null);
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.route_json(cur));
        elsif cur.updated_at is distinct from v_base then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.route_json(cur));
        else
          update public.routes set deleted_at = now() where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.route_json(cur));
        end if;
      else
        raise exception 'Unknown op "%".', v_op using errcode = '22023';
      end if;
    exception when others then
      res := jsonb_build_object('id', item ->> 'id', 'status', 'rejected',
        'reason', case when sqlstate = '23505' then 'This id is already in use.'
                       when sqlstate = '23514' then 'Some details of this route are not valid.'
                       when sqlstate = '42501' then 'This route points at something that isn''t yours.'
                       else sqlerrm end);
    end;
    results := results || jsonb_build_array(res);
  end loop;
  return results;
end $$;

create function public.sync_pull_routes(
  since_updated_at timestamptz default null, since_id uuid default null, max_rows integer default 200)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(private.route_json(x) order by x.updated_at, x.id), '[]'::jsonb)
  from (
    select * from public.routes
    where owner_id = (select auth.uid())
      and (since_updated_at is null
           or (updated_at, id) > (since_updated_at, coalesce(since_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by updated_at, id
    limit least(greatest(coalesce(max_rows, 200), 1), 500)
  ) x;
$$;

revoke all on function public.sync_push_routes(jsonb) from public, anon;
revoke all on function public.sync_pull_routes(timestamptz, uuid, integer) from public, anon;
grant execute on function public.sync_push_routes(jsonb) to authenticated;
grant execute on function public.sync_pull_routes(timestamptz, uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Export: routes join the JSON export.
-- ---------------------------------------------------------------------------
alter function public.export_my_data() rename to export_my_data_2e;
alter function public.export_my_data_2e() set schema private;
revoke all on function private.export_my_data_2e() from public, anon;
grant execute on function private.export_my_data_2e() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_2e() || jsonb_build_object(
    'routes', coalesce((
      select jsonb_agg(private.route_json(x) - 'deleted_at' order by x.created_at, x.id)
      from public.routes x
      where x.owner_id = (select auth.uid()) and x.deleted_at is null
    ), '[]'::jsonb));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
