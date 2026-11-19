-- Wandering — passport stamps on expeditions (ADR 0021).
--
-- An expedition earns a stamp when its planning is charted (all five planning steps done) and
-- another when it is completed. The dates are kept with the expedition so the passport is the same
-- on every device: `charted_on` and `completed_on`, both optional. An older app that doesn't send
-- them leaves them as they are.

alter table public.expeditions
  add column charted_on date check (charted_on >= date '2000-01-01'),
  add column completed_on date check (completed_on >= date '2000-01-01');
grant update (charted_on, completed_on) on table public.expeditions to authenticated;

create or replace function private.expedition_json(x public.expeditions)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', x.id, 'title', x.title, 'description', x.description, 'region_name', x.region_name,
    'start_date', x.start_date, 'end_date', x.end_date, 'budget_amount', x.budget_amount,
    'budget_currency', x.budget_currency, 'intention', x.intention, 'prep_notes', x.prep_notes,
    'status', x.status, 'itinerary', x.itinerary, 'checklist', x.checklist, 'companions', x.companions,
    'bookings', x.bookings, 'charted_on', x.charted_on, 'completed_on', x.completed_on,
    'created_at', x.created_at, 'updated_at', x.updated_at, 'deleted_at', x.deleted_at);
$$;

create or replace function private.expedition_matches(x public.expeditions, p jsonb)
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
     and x.bookings = coalesce(p -> 'bookings', x.bookings)
     and x.charted_on is not distinct from
         case when p ? 'charted_on' then (p ->> 'charted_on')::date else x.charted_on end
     and x.completed_on is not distinct from
         case when p ? 'completed_on' then (p ->> 'completed_on')::date else x.completed_on end
     and x.deleted_at is null;
$$;

create or replace function public.sync_push_expeditions(items jsonb)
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
            budget_amount, budget_currency, intention, prep_notes, status, itinerary, checklist, companions,
            bookings, charted_on, completed_on)
          values (v_id, p ->> 'title', p ->> 'description', p ->> 'region_name', (p ->> 'start_date')::date,
            (p ->> 'end_date')::date, (p ->> 'budget_amount')::numeric, p ->> 'budget_currency',
            p ->> 'intention', p ->> 'prep_notes', coalesce(p ->> 'status', 'planning')::public.expedition_status,
            coalesce(p -> 'itinerary', '[]'), coalesce(p -> 'checklist', '[]'), coalesce(p -> 'companions', '[]'),
            coalesce(p -> 'bookings', '[]'), (p ->> 'charted_on')::date, (p ->> 'completed_on')::date)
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
            companions = coalesce(p -> 'companions', '[]'),
            bookings = coalesce(p -> 'bookings', bookings),
            -- An older app sends no stamp dates: that keeps them, never clears them.
            charted_on = case when p ? 'charted_on' then (p ->> 'charted_on')::date else charted_on end,
            completed_on = case when p ? 'completed_on' then (p ->> 'completed_on')::date else completed_on end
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
