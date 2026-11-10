-- Wandering — live location sharing (Phase 4b; PRODUCT_SPEC S-1..S-6; ADR 0007; DATABASE_SCHEMA §7;
-- PRIVACY_MODEL §2, T2–T5).
--
-- * Off until a person starts a session: who (all friends, groups or chosen friends), how long
--   (15 min, 1 h, 8 h, or until stopped) and how precise (exact, or about 1 km).
-- * One current position per person, overwritten, never kept as history. Approximate sessions are
--   snapped before storage.
-- * Who may see it is decided at read time (can_view_live_location), so stopping, expiry,
--   unfriending, leaving a group and blocking all take effect at once. A job removes stale rows.

create type public.location_precision as enum ('precise', 'approximate');

create table public.location_sharing_sessions (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  audience   public.audience_kind not null,
  precision  public.location_precision not null default 'precise',
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  stopped_at timestamptz,
  check (expires_at is null or expires_at > started_at)
);
-- One active session per person.
create unique index location_sharing_one_active on public.location_sharing_sessions (owner_id)
  where stopped_at is null;

create table public.location_sharing_audience (
  session_id uuid not null references public.location_sharing_sessions (id) on delete cascade,
  owner_id   uuid not null references auth.users (id) on delete cascade,
  member_id  uuid references auth.users (id) on delete cascade,
  group_id   uuid references public.friend_groups (id) on delete cascade,
  check ((member_id is null) <> (group_id is null))
);
create index location_sharing_audience_session on public.location_sharing_audience (session_id);

create table public.live_locations (
  owner_id    uuid primary key references auth.users (id) on delete cascade,
  session_id  uuid not null references public.location_sharing_sessions (id) on delete cascade,
  location    extensions.geography(Point, 4326) not null,
  accuracy_m  real check (accuracy_m is null or accuracy_m >= 0),
  recorded_at timestamptz not null,
  updated_at  timestamptz not null default now()
);

alter table public.location_sharing_sessions enable row level security;
alter table public.location_sharing_sessions force row level security;
alter table public.location_sharing_audience enable row level security;
alter table public.location_sharing_audience force row level security;
alter table public.live_locations enable row level security;
alter table public.live_locations force row level security;
revoke all on table public.location_sharing_sessions, public.location_sharing_audience,
  public.live_locations from anon, authenticated;
-- Reading only; every write goes through the functions below.
grant select on table public.location_sharing_sessions, public.location_sharing_audience,
  public.live_locations to authenticated;
create policy sharing_sessions_own on public.location_sharing_sessions for select to authenticated
  using (owner_id = (select auth.uid()));
create policy sharing_audience_own on public.location_sharing_audience for select to authenticated
  using (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Predicates (PRIVACY_MODEL §2), evaluated at read time.
-- ---------------------------------------------------------------------------
create function private.active_session(owner uuid)
returns public.location_sharing_sessions language sql stable security definer set search_path = '' as $$
  select s.* from public.location_sharing_sessions s
  where s.owner_id = owner and s.stopped_at is null and (s.expires_at is null or s.expires_at > now())
  limit 1;
$$;
revoke all on function private.active_session(uuid) from public, anon, authenticated;

create function private.can_view_live_location(viewer uuid, owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select viewer is not null and owner is not null and viewer <> owner
    and private.are_friends(viewer, owner)
    and exists (
      select 1 from public.location_sharing_sessions s
      where s.owner_id = owner and s.stopped_at is null and (s.expires_at is null or s.expires_at > now())
        and (s.audience = 'all_friends'
             or (s.audience = 'individuals' and exists (
                   select 1 from public.location_sharing_audience a
                   where a.session_id = s.id and a.member_id = viewer))
             or (s.audience = 'groups' and exists (
                   select 1 from public.location_sharing_audience a
                   join public.friend_group_members m on m.group_id = a.group_id and m.owner_id = owner
                   where a.session_id = s.id and m.member_id = viewer))));
$$;
revoke all on function private.can_view_live_location(uuid, uuid) from public, anon;
grant execute on function private.can_view_live_location(uuid, uuid) to authenticated;

create policy live_locations_select on public.live_locations for select to authenticated
  using (owner_id = (select auth.uid()) or private.can_view_live_location((select auth.uid()), owner_id));

-- About 1 km: positions snap to a 0.01° grid (about 1.1 km north–south) before storage.
create function private.snap(p extensions.geography)
returns extensions.geography language sql immutable set search_path = '' as $$
  select extensions.st_setsrid(extensions.st_makepoint(
    round(extensions.st_x(p::extensions.geometry)::numeric, 2)::float8,
    round(extensions.st_y(p::extensions.geometry)::numeric, 2)::float8), 4326)::extensions.geography;
$$;

-- ---------------------------------------------------------------------------
-- Sharing
-- ---------------------------------------------------------------------------
create function private.session_json(s public.location_sharing_sessions)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'audience', s.audience, 'precision', s.precision,
    'started_at', s.started_at, 'expires_at', s.expires_at,
    'members', coalesce((select jsonb_agg(a.member_id) from public.location_sharing_audience a
                         where a.session_id = s.id and a.member_id is not null), '[]'),
    'groups', coalesce((select jsonb_agg(a.group_id) from public.location_sharing_audience a
                        where a.session_id = s.id and a.group_id is not null), '[]'));
$$;
revoke all on function private.session_json(public.location_sharing_sessions) from public, anon;
grant execute on function private.session_json(public.location_sharing_sessions) to authenticated;

-- Starts sharing (replacing any session already running).
-- duration: '15m', '1h', '8h' or 'until_stopped'.
create function public.start_sharing(audience public.audience_kind, duration text,
  exactness public.location_precision default 'precise',
  members uuid[] default '{}', groups uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  s public.location_sharing_sessions;
  ends timestamptz;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  ends := case duration when '15m' then now() + interval '15 minutes'
                        when '1h' then now() + interval '1 hour'
                        when '8h' then now() + interval '8 hours'
                        when 'until_stopped' then null
                        else 'infinity' end;
  if ends = 'infinity' then
    raise exception 'Choose how long to share.' using errcode = '22023';
  end if;
  if audience = 'individuals' and (members is null or cardinality(members) = 0)
     or audience = 'groups' and (groups is null or cardinality(groups) = 0) then
    raise exception 'Choose who can see you.' using errcode = '22023';
  end if;
  if audience = 'individuals' and exists (select 1 from unnest(members) m where not private.are_friends(me, m)) then
    raise exception 'You can share only with friends.' using errcode = '42501';
  end if;
  if audience = 'groups' and exists (
       select 1 from unnest(groups) g
       where not exists (select 1 from public.friend_groups fg where fg.id = g and fg.owner_id = me)) then
    raise exception 'You can share only with your own groups.' using errcode = '42501';
  end if;

  update public.location_sharing_sessions set stopped_at = now()
  where owner_id = me and stopped_at is null;
  delete from public.live_locations where owner_id = me;

  insert into public.location_sharing_sessions (owner_id, audience, "precision", expires_at)
  values (me, audience, exactness, ends) returning * into s;
  if audience = 'individuals' then
    insert into public.location_sharing_audience (session_id, owner_id, member_id)
    select s.id, me, m from unnest(members) m;
  elsif audience = 'groups' then
    insert into public.location_sharing_audience (session_id, owner_id, group_id)
    select s.id, me, g from unnest(groups) g;
  end if;
  perform private.audit(me, 'sharing.started', null);
  return private.session_json(s);
end $$;
revoke all on function public.start_sharing(public.audience_kind, text, public.location_precision, uuid[], uuid[]) from public, anon;
grant execute on function public.start_sharing(public.audience_kind, text, public.location_precision, uuid[], uuid[]) to authenticated;

-- Stops sharing: the session ends and the current position is deleted at once.
create function public.stop_sharing()
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  update public.location_sharing_sessions set stopped_at = now() where owner_id = me and stopped_at is null;
  delete from public.live_locations where owner_id = me;
  perform private.audit(me, 'sharing.stopped', null);
end $$;
revoke all on function public.stop_sharing() from public, anon;
grant execute on function public.stop_sharing() to authenticated;

-- Your current session, or null.
create function public.my_sharing()
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.session_json(s) from private.active_session(auth.uid()) s where s.id is not null;
$$;
revoke all on function public.my_sharing() from public, anon;
grant execute on function public.my_sharing() to authenticated;

-- Updates your one current position, if you're sharing. Returns false when not sharing (the
-- phone then stops sending). Snapped before storage for approximate sessions.
create function public.update_live_location(lat double precision, lng double precision,
  accuracy_m real default null, recorded_at timestamptz default now())
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  s public.location_sharing_sessions;
  p extensions.geography;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if lat is null or lng is null or abs(lat) > 90 or abs(lng) > 180 then
    raise exception 'That position is not valid.' using errcode = '22023';
  end if;
  s := private.active_session(me);
  if s.id is null then
    delete from public.live_locations where owner_id = me;
    return false;
  end if;
  p := extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography;
  if s.precision = 'approximate' then p := private.snap(p); end if;
  insert into public.live_locations (owner_id, session_id, location, accuracy_m, recorded_at, updated_at)
  values (me, s.id, p,
          case when s.precision = 'approximate' then greatest(coalesce(accuracy_m, 0), 1000) else accuracy_m end,
          least(coalesce(recorded_at, now()), now()), now())
  on conflict (owner_id) do update set session_id = excluded.session_id, location = excluded.location,
    accuracy_m = excluded.accuracy_m, recorded_at = excluded.recorded_at, updated_at = now()
  where public.live_locations.recorded_at <= excluded.recorded_at;
  return true;
end $$;
revoke all on function public.update_live_location(double precision, double precision, real, timestamptz) from public, anon;
grant execute on function public.update_live_location(double precision, double precision, real, timestamptz) to authenticated;

-- Friends whose position you may see right now, with their basics and how fresh it is.
create function public.get_friend_locations()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'friend_id', l.owner_id, 'handle', p.handle, 'display_name', p.display_name,
      'avatar_updated_at', p.avatar_updated_at,
      'lat', extensions.st_y(l.location::extensions.geometry),
      'lng', extensions.st_x(l.location::extensions.geometry),
      'accuracy_m', l.accuracy_m, 'recorded_at', l.recorded_at, 'precision', s.precision,
      'expires_at', s.expires_at) order by p.display_name), '[]')
  from public.live_locations l
  join public.location_sharing_sessions s on s.id = l.session_id
  join public.profiles p on p.id = l.owner_id and p.deleted_at is null
  where auth.uid() is not null and private.can_view_live_location(auth.uid(), l.owner_id);
$$;
revoke all on function public.get_friend_locations() from public, anon;
grant execute on function public.get_friend_locations() to authenticated;

-- ---------------------------------------------------------------------------
-- Every minute: positions of ended or expired sessions are deleted (T3).
-- ---------------------------------------------------------------------------
create function private.expire_live_locations()
returns integer language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
  delete from public.live_locations l
  using public.location_sharing_sessions s
  where s.id = l.session_id
    and (s.stopped_at is not null or (s.expires_at is not null and s.expires_at <= now()));
  get diagnostics removed = row_count;
  update public.location_sharing_sessions set stopped_at = expires_at
  where stopped_at is null and expires_at is not null and expires_at <= now();
  -- Sessions are kept 90 days for the owner's own history, then removed (DATABASE_SCHEMA §11).
  delete from public.location_sharing_sessions where stopped_at < now() - interval '90 days';
  return removed;
end $$;
revoke all on function private.expire_live_locations() from public, anon, authenticated;
select cron.schedule('wandering-expire-live-locations', '* * * * *', 'select private.expire_live_locations()');

-- A block also ends what the blocked person could see, at once (T5): their row is unreadable via
-- are_friends already; this removes any audience entry naming them.
create function private.on_block_end_audience()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.location_sharing_audience
  where (owner_id = new.blocker_id and member_id = new.blocked_id)
     or (owner_id = new.blocked_id and member_id = new.blocker_id);
  return new;
end $$;
revoke all on function private.on_block_end_audience() from public, anon, authenticated;
create trigger blocks_end_audience after insert on public.blocks
  for each row execute function private.on_block_end_audience();

-- ---------------------------------------------------------------------------
-- Export: your sharing history (when and with whom, never where).
-- ---------------------------------------------------------------------------
alter function public.export_my_data() rename to export_my_data_4a;
alter function public.export_my_data_4a() set schema private;
revoke all on function private.export_my_data_4a() from public, anon;
grant execute on function private.export_my_data_4a() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_4a() || jsonb_build_object(
    'location_sharing_sessions', coalesce((
      select jsonb_agg(private.session_json(s) || jsonb_build_object('stopped_at', s.stopped_at)
                       order by s.started_at)
      from public.location_sharing_sessions s where s.owner_id = (select auth.uid())), '[]'));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
