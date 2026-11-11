-- Wandering — "a new version is ready" for the Android test app (friends beta, 11 Nov 2026).
--
-- One row per platform: the newest test build's version, its download link and a line about what's
-- new. The app reads it when it opens and offers to update. It holds nothing personal, so anyone
-- may read it; only the service role (scripts/publish-test-app.mjs) writes it.

create table public.app_releases (
  platform     text primary key check (platform in ('android', 'ios')),
  version_code integer not null check (version_code > 0),
  version      text not null check (char_length(version) <= 20),
  url          text not null check (url ~ '^https://'),
  notes        text check (char_length(notes) <= 500),
  published_at timestamptz not null default now()
);

alter table public.app_releases enable row level security;
alter table public.app_releases force row level security;
revoke all on table public.app_releases from anon, authenticated;
grant select on table public.app_releases to anon, authenticated;
create policy app_releases_read on public.app_releases for select to anon, authenticated using (true);
