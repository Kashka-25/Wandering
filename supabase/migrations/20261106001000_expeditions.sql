-- Wandering — expeditions (Phase 2e; PRODUCT_SPEC E-1, E-2; ADR 0013).
-- One owner-only synced row per expedition, with its itinerary, checklist and companions inside.

create type public.expedition_status as enum ('planning', 'active', 'completed', 'abandoned');

-- Shape checks for the three lists. Immutable, so they can back a CHECK constraint.
create function private.valid_expedition_lists(itinerary jsonb, checklist jsonb, companions jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare e jsonb;
begin
  if jsonb_typeof(itinerary) <> 'array' or jsonb_array_length(itinerary) > 100
     or jsonb_typeof(checklist) <> 'array' or jsonb_array_length(checklist) > 200
     or jsonb_typeof(companions) <> 'array' or jsonb_array_length(companions) > 20 then
    return false;
  end if;
  for e in select * from jsonb_array_elements(itinerary) loop
    if jsonb_typeof(e) <> 'object'
       or (e ->> 'destination_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or char_length(coalesce(e ->> 'notes', '')) > 2000
       or coalesce(e ->> 'arrive', '2000-01-01') !~ '^\d{4}-\d{2}-\d{2}$'
       or coalesce(e ->> 'depart', '2000-01-01') !~ '^\d{4}-\d{2}-\d{2}$'
       or exists (select 1 from jsonb_object_keys(e) k where k not in ('destination_id', 'notes', 'arrive', 'depart')) then
      return false;
    end if;
  end loop;
  for e in select * from jsonb_array_elements(checklist) loop
    if jsonb_typeof(e) <> 'object'
       or char_length(coalesce(e ->> 'id', '')) not between 1 and 64
       or char_length(trim(coalesce(e ->> 'label', ''))) not between 1 and 200
       or jsonb_typeof(e -> 'done') <> 'boolean'
       or exists (select 1 from jsonb_object_keys(e) k where k not in ('id', 'label', 'done')) then
      return false;
    end if;
  end loop;
  for e in select * from jsonb_array_elements(companions) loop
    if jsonb_typeof(e) <> 'object'
       or char_length(trim(coalesce(e ->> 'name', ''))) not between 1 and 80
       or exists (select 1 from jsonb_object_keys(e) k where k <> 'name') then
      return false;
    end if;
  end loop;
  return true;
end $$;

create table public.expeditions (
  id              uuid primary key,
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title           text not null check (char_length(trim(title)) between 1 and 200),
  description     text check (char_length(description) <= 5000),
  region_name     text check (char_length(region_name) <= 200),
  start_date      date,
  end_date        date,
  budget_amount   numeric(12, 2) check (budget_amount >= 0),
  budget_currency char(3) check (budget_currency ~ '^[A-Z]{3}$'),
  intention       text check (char_length(intention) <= 2000),
  prep_notes      text check (char_length(prep_notes) <= 20000),
  status          public.expedition_status not null default 'planning',
  itinerary       jsonb not null default '[]',
  checklist       jsonb not null default '[]',
  companions      jsonb not null default '[]',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  check (start_date is null or end_date is null or end_date >= start_date),
  check ((budget_amount is null) = (budget_currency is null)),
  check (private.valid_expedition_lists(itinerary, checklist, companions))
);
create index expeditions_owner on public.expeditions (owner_id, start_date) where deleted_at is null;
create index expeditions_sync on public.expeditions (owner_id, updated_at, id);

create trigger expeditions_updated_at before update on public.expeditions
  for each row execute function private.set_updated_at();

alter table public.expeditions enable row level security;
alter table public.expeditions force row level security;
revoke all on table public.expeditions from anon, authenticated;
grant select, insert on table public.expeditions to authenticated;
grant update (title, description, region_name, start_date, end_date, budget_amount, budget_currency,
              intention, prep_notes, status, itinerary, checklist, companions, deleted_at)
  on table public.expeditions to authenticated;

create policy expeditions_select_own on public.expeditions
  for select to authenticated using (owner_id = (select auth.uid()));
create policy expeditions_insert_own on public.expeditions
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy expeditions_update_own on public.expeditions
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Sync (same contract as the other tables).
-- ---------------------------------------------------------------------------
create function private.expedition_json(x public.expeditions)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', x.id, 'title', x.title, 'description', x.description, 'region_name', x.region_name,
    'start_date', x.start_date, 'end_date', x.end_date, 'budget_amount', x.budget_amount,
    'budget_currency', x.budget_currency, 'intention', x.intention, 'prep_notes', x.prep_notes,
    'status', x.status, 'itinerary', x.itinerary, 'checklist', x.checklist, 'companions', x.companions,
    'created_at', x.created_at, 'updated_at', x.updated_at, 'deleted_at', x.deleted_at);
$$;

-- Same values as the payload? Makes a retried upload after a lost reply idempotent.
create function private.expedition_matches(x public.expeditions, p jsonb)
returns boolean language sql stable set search_path = '' as $$
  select x.title = p ->> 'title'
     and x.description is not distinct from p ->> 'description'
     and x.region_name is not distinct from p ->> 'region_name'
     and x.start_date is not distinct from (p ->> 'start_date')::date
     and x.end_date is not distinct from (p ->> 'end_date')::date
     and x.budget_amount is not distinct from (p ->> 'budget_amount')::numeric
     and x.budget_currency is not distinct from p ->> 'budget_currency'
     and x.intention is not distinct from p ->> 'intention'
     and x.prep_notes is not distinct from p ->> 'prep_notes'
     and x.status::text = coalesce(p ->> 'status', 'planning')
     and x.itinerary = coalesce(p -> 'itinerary', '[]')
     and x.checklist = coalesce(p -> 'checklist', '[]')
     and x.companions = coalesce(p -> 'companions', '[]')
     and x.deleted_at is null;
$$;

revoke all on function private.expedition_json(public.expeditions) from public, anon;
revoke all on function private.expedition_matches(public.expeditions, jsonb) from public, anon;
grant execute on function private.expedition_json(public.expeditions) to authenticated;
grant execute on function private.expedition_matches(public.expeditions, jsonb) to authenticated;

create function public.sync_push_expeditions(items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb; v_id uuid; v_op text; v_base timestamptz; p jsonb;
  cur public.expeditions; v_found boolean; results jsonb := '[]'::jsonb; res jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then
    raise exception 'Send between 0 and 500 items per call.' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    begin
      v_id := (item ->> 'id')::uuid; v_op := item ->> 'op';
      v_base := (item ->> 'base_updated_at')::timestamptz; p := coalesce(item -> 'payload', '{}'::jsonb);
      select * into cur from public.expeditions where id = v_id;
      v_found := found;
      if v_op = 'upsert' then
        if (p ->> 'id')::uuid is distinct from v_id then
          raise exception 'Payload id does not match item id.' using errcode = '22023';
        end if;
        if not v_found then
          insert into public.expeditions (id, title, description, region_name, start_date, end_date,
            budget_amount, budget_currency, intention, prep_notes, status, itinerary, checklist, companions)
          values (v_id, p ->> 'title', p ->> 'description', p ->> 'region_name', (p ->> 'start_date')::date,
            (p ->> 'end_date')::date, (p ->> 'budget_amount')::numeric, p ->> 'budget_currency',
            p ->> 'intention', p ->> 'prep_notes', coalesce(p ->> 'status', 'planning')::public.expedition_status,
            coalesce(p -> 'itinerary', '[]'), coalesce(p -> 'checklist', '[]'), coalesce(p -> 'companions', '[]'))
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_json(cur));
        elsif v_base is null and private.expedition_matches(cur, p) then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_json(cur));
        elsif cur.updated_at is distinct from v_base or cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.expedition_json(cur));
        else
          update public.expeditions set title = p ->> 'title', description = p ->> 'description',
            region_name = p ->> 'region_name', start_date = (p ->> 'start_date')::date,
            end_date = (p ->> 'end_date')::date, budget_amount = (p ->> 'budget_amount')::numeric,
            budget_currency = p ->> 'budget_currency', intention = p ->> 'intention',
            prep_notes = p ->> 'prep_notes',
            status = coalesce(p ->> 'status', 'planning')::public.expedition_status,
            itinerary = coalesce(p -> 'itinerary', '[]'), checklist = coalesce(p -> 'checklist', '[]'),
            companions = coalesce(p -> 'companions', '[]')
          where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_json(cur));
        end if;
      elsif v_op = 'delete' then
        if not v_found then res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', null);
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_json(cur));
        elsif cur.updated_at is distinct from v_base then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.expedition_json(cur));
        else
          update public.expeditions set deleted_at = now() where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.expedition_json(cur));
        end if;
      else
        raise exception 'Unknown op "%".', v_op using errcode = '22023';
      end if;
    exception when others then
      res := jsonb_build_object('id', item ->> 'id', 'status', 'rejected',
        'reason', case when sqlstate = '23505' then 'This id is already in use.'
                       when sqlstate = '23514' then 'Some details of this expedition are not valid.'
                       else sqlerrm end);
    end;
    results := results || jsonb_build_array(res);
  end loop;
  return results;
end $$;

create function public.sync_pull_expeditions(
  since_updated_at timestamptz default null, since_id uuid default null, max_rows integer default 200)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(private.expedition_json(x) order by x.updated_at, x.id), '[]'::jsonb)
  from (
    select * from public.expeditions
    where owner_id = (select auth.uid())
      and (since_updated_at is null
           or (updated_at, id) > (since_updated_at, coalesce(since_id, '00000000-0000-0000-0000-000000000000'::uuid)))
    order by updated_at, id
    limit least(greatest(coalesce(max_rows, 200), 1), 500)
  ) x;
$$;

revoke all on function public.sync_push_expeditions(jsonb) from public, anon;
revoke all on function public.sync_pull_expeditions(timestamptz, uuid, integer) from public, anon;
grant execute on function public.sync_push_expeditions(jsonb) to authenticated;
grant execute on function public.sync_pull_expeditions(timestamptz, uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Export: expeditions join the JSON export.
-- ---------------------------------------------------------------------------
alter function public.export_my_data() rename to export_my_data_2d;
alter function public.export_my_data_2d() set schema private;
revoke all on function private.export_my_data_2d() from public, anon;
grant execute on function private.export_my_data_2d() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_2d() || jsonb_build_object(
    'expeditions', coalesce((
      select jsonb_agg(private.expedition_json(x) - 'deleted_at' order by x.created_at, x.id)
      from public.expeditions x
      where x.owner_id = (select auth.uid()) and x.deleted_at is null
    ), '[]'::jsonb));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
