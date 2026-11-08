-- Wandering — destination status history (ADR 0010, PRODUCT_SPEC D-5).
-- Every status a place has had is kept, append-only, so revisits never erase the past.
--
-- Events are written by a trigger when a change reaches the server, so `changed_at` is the time
-- the change was synced. Several changes made offline before one sync are recorded as one step
-- (the device sends only the latest state). Visits (`destination_visits`) arrive with check-ins.

create table public.destination_status_events (
  id             bigint generated always as identity primary key,
  destination_id uuid not null references public.destinations (id) on delete cascade,
  owner_id       uuid not null references auth.users (id) on delete cascade,
  from_status    public.destination_status,          -- null when the place was first saved
  to_status      public.destination_status not null,
  changed_at     timestamptz not null default now()
);
create index destination_status_events_destination
  on public.destination_status_events (destination_id, changed_at, id);
create index destination_status_events_owner
  on public.destination_status_events (owner_id, changed_at);

alter table public.destination_status_events enable row level security;
alter table public.destination_status_events force row level security;

-- Read-only for the owner. Nobody can write, edit or delete history directly.
revoke all on table public.destination_status_events from anon, authenticated;
grant select on table public.destination_status_events to authenticated;

create policy destination_status_events_select_own on public.destination_status_events
  for select to authenticated
  using (owner_id = (select auth.uid()));

create function private.record_destination_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.destination_status_events (destination_id, owner_id, from_status, to_status)
    values (new.id, new.owner_id, null, new.status);
  elsif new.status is distinct from old.status then
    insert into public.destination_status_events (destination_id, owner_id, from_status, to_status)
    values (new.id, new.owner_id, old.status, new.status);
  end if;
  return null;
end;
$$;
revoke all on function private.record_destination_status() from public, anon, authenticated;

create trigger destinations_record_status
  after insert or update of status on public.destinations
  for each row execute function private.record_destination_status();

-- Places saved before this migration get a starting point, so every place has history.
insert into public.destination_status_events (destination_id, owner_id, from_status, to_status, changed_at)
select d.id, d.owner_id, null, d.status, d.created_at
from public.destinations d;

-- ---------------------------------------------------------------------------
-- Export v1 gains the status history. The existing builder moves to `private` unchanged,
-- and the public function adds the new section, so nothing in the original is copied.
-- ---------------------------------------------------------------------------
alter function public.export_my_data() set schema private;
alter function private.export_my_data() rename to export_my_data_base;
revoke all on function private.export_my_data_base() from public, anon;
grant execute on function private.export_my_data_base() to authenticated;

create function public.export_my_data()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.export_my_data_base() || jsonb_build_object(
    'destination_status_history', coalesce((
      select jsonb_agg(jsonb_build_object(
               'destination_id', e.destination_id,
               'from', e.from_status,
               'to', e.to_status,
               'at', e.changed_at)
             order by e.changed_at, e.id)
      from public.destination_status_events e
      where e.owner_id = (select auth.uid())
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
