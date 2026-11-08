-- Wandering — Identity & Accounts domain: profiles, user_settings, audit_events.
-- Privacy defaults: tracking OFF, nearby discovery OFF (PRODUCT_SPEC principles 6–7).

-- ---------------------------------------------------------------------------
-- profiles: public-ish basics (handle, display name, avatar, bio).
-- The read policy is added in the social-graph migration, because it depends
-- on blocks.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  handle          text not null unique check (handle ~ '^[a-z0-9_]{3,30}$'),
  display_name    text not null check (char_length(display_name) between 1 and 80),
  avatar_media_id uuid,
  bio             text check (char_length(bio) <= 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (handle, display_name, avatar_media_id, bio) on table public.profiles to authenticated;

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- user_settings: owner only, always.
-- ---------------------------------------------------------------------------
create table public.user_settings (
  user_id                  uuid primary key references auth.users (id) on delete cascade,
  tracking_mode            public.tracking_mode not null default 'off',
  auto_tracking            jsonb not null default '{}'::jsonb,
  nearby_discovery_enabled boolean not null default false,
  nearby_radius_m          integer not null default 2000 check (nearby_radius_m between 200 and 20000),
  default_story_audience   public.audience_kind not null default 'all_friends',
  default_share_duration   text not null default '1h'
                             check (default_share_duration in ('15m', '1h', '8h', 'until_stopped')),
  friend_requests_from     text not null default 'everyone'
                             check (friend_requests_from in ('everyone', 'nobody')),
  raw_track_retention      text not null default '365d'
                             check (raw_track_retention in ('30d', '365d', 'forever')),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create trigger user_settings_updated_at before update on public.user_settings
  for each row execute function private.set_updated_at();

alter table public.user_settings enable row level security;
alter table public.user_settings force row level security;

revoke all on table public.user_settings from anon, authenticated;
grant select on table public.user_settings to authenticated;
grant update (
  tracking_mode, auto_tracking, nearby_discovery_enabled, nearby_radius_m,
  default_story_audience, default_share_duration, friend_requests_from, raw_track_retention
) on table public.user_settings to authenticated;

create policy user_settings_select_own on public.user_settings
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy user_settings_update_own on public.user_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- audit_events: security-relevant actions. Written only by server functions.
-- The actor can read their own events. Never stores coordinates.
-- ---------------------------------------------------------------------------
create table public.audit_events (
  id         bigint generated always as identity primary key,
  actor_id   uuid references auth.users (id) on delete set null,
  event      text not null check (event ~ '^[a-z_]+\.[a-z_]+$'),
  subject_id uuid,
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_events_actor on public.audit_events (actor_id, created_at desc);

alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;

revoke all on table public.audit_events from anon, authenticated;
grant select on table public.audit_events to authenticated;

create policy audit_events_select_own on public.audit_events
  for select to authenticated
  using (actor_id = (select auth.uid()));

create function private.audit(p_actor uuid, p_event text, p_subject uuid, p_meta jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_events (actor_id, event, subject_id, meta)
  values (p_actor, p_event, p_subject, coalesce(p_meta, '{}'::jsonb));
$$;
revoke all on function private.audit(uuid, text, uuid, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- On sign-up, create a profile and privacy-default settings.
-- The requested handle comes from the sign-up metadata. If it is missing,
-- invalid or taken, a generated handle is used. The user can change it later.
-- ---------------------------------------------------------------------------
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_handle text := lower(coalesce(new.raw_user_meta_data ->> 'handle', ''));
  v_name   text := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), 'Wanderer'), 80);
begin
  -- Generated handles use random hex rather than the user id, because ids
  -- can share long prefixes (e.g. time-ordered UUIDs) and would collide.
  while v_handle !~ '^[a-z0-9_]{3,30}$'
        or exists (select 1 from public.profiles p where p.handle = v_handle) loop
    v_handle := 'wanderer_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  end loop;

  insert into public.profiles (id, handle, display_name) values (new.id, v_handle, v_name);
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
