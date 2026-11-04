-- Wandering — foundation: extensions, private schema, shared helpers.
-- See docs/ARCHITECTURE.md and docs/PRIVACY_MODEL.md.

create extension if not exists postgis with schema extensions;

-- `private` holds internal helpers and data. It is NOT in the API's exposed
-- schemas (supabase/config.toml [api].schemas), so clients cannot call or
-- read anything here directly. `authenticated` gets USAGE only so that RLS
-- policies can call the predicate functions explicitly granted below.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

-- Shared enums (mirrored in packages/domain).
create type public.tracking_mode as enum ('off', 'active_journey', 'automatic');
create type public.audience_kind as enum ('all_friends', 'groups', 'individuals');
create type public.friendship_status as enum ('pending', 'accepted');

-- Server-side updated_at. Sync cursors rely on this, never on client clocks (ADR 0005).
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.set_updated_at() from public;

-- Simple sliding-window rate limiting for abuse-prone RPCs (PRIVACY_MODEL T12).
create table private.rate_limit_events (
  user_id    uuid        not null,
  action     text        not null,
  created_at timestamptz not null default now()
);
create index rate_limit_events_lookup on private.rate_limit_events (user_id, action, created_at desc);

-- Returns true and records the event if the user is under the limit. Returns false otherwise.
create function private.consume_rate_limit(p_user uuid, p_action text, p_max int, p_window interval)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  select count(*) into v_count
  from private.rate_limit_events
  where user_id = p_user and action = p_action and created_at > now() - p_window;

  if v_count >= p_max then
    return false;
  end if;

  insert into private.rate_limit_events (user_id, action) values (p_user, p_action);
  return true;
end;
$$;
revoke all on function private.consume_rate_limit(uuid, text, int, interval) from public, anon, authenticated;
