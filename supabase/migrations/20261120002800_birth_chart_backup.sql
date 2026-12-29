-- Celestial Atlas: an optional, private backup of the owner's birth details (proposal §8, decision 3).
-- Birth details live on the phone by default. Only when the owner switches on "Back up privately"
-- does the app write this row; switching it off deletes it. One row per account, readable and
-- writable by its owner only: never by friends, other users or anon. Deleting the account deletes
-- it (cascade), and it is included in "Export my data".

create table public.birth_charts (
  owner_id           uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  birth_date         date not null check (birth_date >= date '1800-01-01'),
  birth_time         text check (birth_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  time_accuracy      text not null check (time_accuracy in ('exact', 'window', 'unknown')),
  window_start       text check (window_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  window_end         text check (window_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  place_name         text not null check (char_length(trim(place_name)) between 1 and 200),
  lat                double precision not null check (lat between -90 and 90),
  lng                double precision not null check (lng between -180 and 180),
  tz_name            text not null check (char_length(tz_name) between 1 and 64),
  utc_offset_seconds integer check (utc_offset_seconds between -43200 and 50400),
  offset_overridden  boolean not null default false,
  utc_instant        timestamptz,
  engine_version     text not null check (char_length(engine_version) between 1 and 100),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- What each accuracy needs, as the app checks it.
  check (time_accuracy <> 'exact' or (birth_time is not null and utc_instant is not null)),
  check (time_accuracy <> 'window' or (window_start is not null and window_end is not null
                                       and window_end > window_start and utc_instant is not null)),
  check (time_accuracy <> 'unknown' or (birth_time is null and utc_instant is null
                                        and utc_offset_seconds is null))
);

create trigger birth_charts_updated_at before update on public.birth_charts
  for each row execute function private.set_updated_at();

alter table public.birth_charts enable row level security;
alter table public.birth_charts force row level security;
revoke all on table public.birth_charts from anon, authenticated;
grant select, insert, delete on table public.birth_charts to authenticated;
grant update (birth_date, birth_time, time_accuracy, window_start, window_end, place_name, lat, lng,
              tz_name, utc_offset_seconds, offset_overridden, utc_instant, engine_version)
  on table public.birth_charts to authenticated;

create policy birth_charts_select_own on public.birth_charts
  for select to authenticated using (owner_id = (select auth.uid()));
create policy birth_charts_insert_own on public.birth_charts
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy birth_charts_update_own on public.birth_charts
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy birth_charts_delete_own on public.birth_charts
  for delete to authenticated using (owner_id = (select auth.uid()));

-- "Export my data" includes the backup, if there is one.
alter function public.export_my_data() rename to export_my_data_g;
alter function public.export_my_data_g() set schema private;
revoke all on function private.export_my_data_g() from public, anon;
grant execute on function private.export_my_data_g() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_g() || jsonb_build_object(
    'birth_chart', (
      select to_jsonb(b) - 'owner_id'
      from public.birth_charts b
      where b.owner_id = (select auth.uid())
    ));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
