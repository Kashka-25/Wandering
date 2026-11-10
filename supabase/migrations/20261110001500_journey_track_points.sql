-- Wandering — raw journey points, backed up with retention (Phase 3b; DATABASE_SCHEMA §3, §11; ADR 0016).
-- The phone uploads the full GPS detail of a saved journey so a lost phone doesn't lose it. The most
-- sensitive table in Wandering: owner-only, never shared, never in a notification, and kept only as
-- long as its owner chose in user_settings.raw_track_retention (30 days, 365 days by default, or
-- forever). The simplified path on `journeys` is kept either way.

create table public.journey_track_points (
  journey_id  uuid not null references public.journeys (id) on delete cascade,
  owner_id    uuid not null references auth.users (id) on delete cascade,
  recorded_at timestamptz not null,
  segment     integer not null default 0 check (segment >= 0),
  location    extensions.geography(Point, 4326) not null,
  accuracy_m  real check (accuracy_m is null or accuracy_m >= 0),
  altitude_m  real,
  speed_mps   real check (speed_mps is null or speed_mps >= 0),
  heading     real check (heading is null or (heading >= 0 and heading <= 360)),
  primary key (journey_id, recorded_at)
);
create index journey_track_points_owner on public.journey_track_points (owner_id);
create index journey_track_points_time on public.journey_track_points using brin (recorded_at);

alter table public.journey_track_points enable row level security;
alter table public.journey_track_points force row level security;
-- Read your own; writing goes only through upload_track_points, which checks everything.
revoke all on table public.journey_track_points from anon, authenticated;
grant select on table public.journey_track_points to authenticated;
create policy journey_track_points_select_own on public.journey_track_points
  for select to authenticated using (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Upload: up to 500 points per call, idempotent on (journey, time). Only into your own saved,
-- undeleted journey, and only points within its recorded time.
-- points: [{ "recorded_at", "lat", "lng", "segment"?, "accuracy_m"?, "altitude_m"?, "speed_mps"?, "heading"? }]
-- ---------------------------------------------------------------------------
create function public.upload_track_points(journey uuid, points jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  j public.journeys;
  added integer;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(points) <> 'array' or jsonb_array_length(points) > 500 then
    raise exception 'Send between 0 and 500 points per call.' using errcode = '22023';
  end if;
  select * into j from public.journeys where id = journey;
  if not found or j.owner_id <> me or j.deleted_at is not null then
    raise exception 'This journey isn''t yours.' using errcode = '42501';
  end if;
  if exists (
    select 1 from jsonb_array_elements(points) p
    where jsonb_typeof(p -> 'lat') <> 'number' or jsonb_typeof(p -> 'lng') <> 'number'
       or abs((p ->> 'lat')::float8) > 90 or abs((p ->> 'lng')::float8) > 180
       or (p ->> 'recorded_at') is null
       or (p ->> 'recorded_at')::timestamptz < j.started_at - interval '1 minute'
       or (p ->> 'recorded_at')::timestamptz > j.ended_at + interval '1 minute'
  ) then
    raise exception 'Some points are not valid for this journey.' using errcode = '22023';
  end if;

  insert into public.journey_track_points
    (journey_id, owner_id, recorded_at, segment, location, accuracy_m, altitude_m, speed_mps, heading)
  select journey, me, (p ->> 'recorded_at')::timestamptz, coalesce((p ->> 'segment')::integer, 0),
         extensions.st_setsrid(extensions.st_makepoint((p ->> 'lng')::float8, (p ->> 'lat')::float8), 4326)::extensions.geography,
         (p ->> 'accuracy_m')::real, (p ->> 'altitude_m')::real, (p ->> 'speed_mps')::real,
         case when (p ->> 'heading') is null then null
              else mod(mod((p ->> 'heading')::numeric, 360) + 360, 360)::real end
  from jsonb_array_elements(points) p
  on conflict (journey_id, recorded_at) do nothing;
  get diagnostics added = row_count;

  return jsonb_build_object('added', added);
end $$;
revoke all on function public.upload_track_points(uuid, jsonb) from public, anon;
grant execute on function public.upload_track_points(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Retention. A deleted journey loses its raw points at once. Otherwise a nightly job removes points
-- older than the owner's choice, counted from when the journey was saved.
-- ---------------------------------------------------------------------------
create function private.drop_points_of_deleted_journey()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.journey_track_points where journey_id = new.id;
  end if;
  return new;
end $$;
revoke all on function private.drop_points_of_deleted_journey() from public, anon, authenticated;
create trigger journeys_drop_points_when_deleted after update of deleted_at on public.journeys
  for each row execute function private.drop_points_of_deleted_journey();

create function private.purge_expired_track_points()
returns integer language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
  delete from public.journey_track_points t
  using public.journeys j
  left join public.user_settings s on s.user_id = j.owner_id
  where t.journey_id = j.id
    and (j.deleted_at is not null
         or (coalesce(s.raw_track_retention, '365d') = '30d' and j.created_at < now() - interval '30 days')
         or (coalesce(s.raw_track_retention, '365d') = '365d' and j.created_at < now() - interval '365 days'));
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke all on function private.purge_expired_track_points() from public, anon, authenticated;

select cron.schedule(
  'wandering-purge-track-points',
  '41 3 * * *',
  'select private.purge_expired_track_points()'
);

-- ---------------------------------------------------------------------------
-- Export: raw points join the JSON export, grouped by journey.
-- ---------------------------------------------------------------------------
alter function public.export_my_data() rename to export_my_data_3a;
alter function public.export_my_data_3a() set schema private;
revoke all on function private.export_my_data_3a() from public, anon;
grant execute on function private.export_my_data_3a() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_3a() || jsonb_build_object(
    'journey_track_points', coalesce((
      select jsonb_object_agg(journey_id, pts)
      from (
        select t.journey_id, jsonb_agg(jsonb_build_object(
                 'recorded_at', t.recorded_at, 'segment', t.segment,
                 'lat', extensions.st_y(t.location::extensions.geometry),
                 'lng', extensions.st_x(t.location::extensions.geometry),
                 'accuracy_m', t.accuracy_m, 'altitude_m', t.altitude_m,
                 'speed_mps', t.speed_mps, 'heading', t.heading) order by t.recorded_at) as pts
        from public.journey_track_points t
        where t.owner_id = (select auth.uid())
        group by t.journey_id
      ) g
    ), '{}'::jsonb));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
