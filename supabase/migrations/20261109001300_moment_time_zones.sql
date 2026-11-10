-- Wandering — Moments remember the time zone they were written in (refinement after Phase 2).
-- A Moment's time is shown as it was where it happened (07:40 in Lisbon stays 07:40 when read in
-- Sydney). The phone records its IANA zone, e.g. "Europe/Lisbon", when the Moment is written.
-- Older app versions don't send it: an upload without "tz" keeps the zone already stored.

alter table public.moments
  add column tz text check (tz is null or tz ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+){0,2}$');

grant update (tz) on table public.moments to authenticated;

create or replace function private.moment_json(m public.moments)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'title', m.title, 'body', m.body,
    'lat', case when m.location is null then null else extensions.st_y(m.location::extensions.geometry) end,
    'lng', case when m.location is null then null else extensions.st_x(m.location::extensions.geometry) end,
    'place_name', m.place_name, 'occurred_at', m.occurred_at, 'tz', m.tz, 'tags', to_jsonb(m.tags),
    'destination_id', m.destination_id,
    'created_at', m.created_at, 'updated_at', m.updated_at, 'deleted_at', m.deleted_at);
$$;

create or replace function private.moment_matches(m public.moments, p jsonb)
returns boolean language sql stable set search_path = '' as $$
  select m.title is not distinct from p ->> 'title'
     and m.body is not distinct from p ->> 'body'
     and (case when m.location is null then null else extensions.st_y(m.location::extensions.geometry) end)
           is not distinct from (p ->> 'lat')::float8
     and (case when m.location is null then null else extensions.st_x(m.location::extensions.geometry) end)
           is not distinct from (p ->> 'lng')::float8
     and m.place_name is not distinct from p ->> 'place_name'
     and m.occurred_at = (p ->> 'occurred_at')::timestamptz
     and m.tz is not distinct from (case when p ? 'tz' then p ->> 'tz' else m.tz end)
     and to_jsonb(m.tags) = coalesce(p -> 'tags', '[]'::jsonb)
     and m.destination_id is not distinct from (p ->> 'destination_id')::uuid
     and m.deleted_at is null;
$$;

create or replace function public.sync_push_moments(items jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item jsonb; v_id uuid; v_op text; v_base timestamptz; p jsonb;
  cur public.moments; v_found boolean; results jsonb := '[]'::jsonb; res jsonb;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 500 then
    raise exception 'Send between 0 and 500 items per call.' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(items) loop
    begin
      v_id := (item ->> 'id')::uuid; v_op := item ->> 'op';
      v_base := (item ->> 'base_updated_at')::timestamptz; p := coalesce(item -> 'payload', '{}'::jsonb);
      select * into cur from public.moments where id = v_id;
      v_found := found;
      if v_op = 'upsert' then
        if (p ->> 'id')::uuid is distinct from v_id then
          raise exception 'Payload id does not match item id.' using errcode = '22023';
        end if;
        if not v_found then
          insert into public.moments (id, title, body, location, place_name, occurred_at, tz, tags, destination_id)
          values (v_id, p ->> 'title', p ->> 'body', private.moment_point(p), p ->> 'place_name',
                  (p ->> 'occurred_at')::timestamptz, p ->> 'tz',
                  coalesce(array(select jsonb_array_elements_text(p -> 'tags')), '{}'),
                  (p ->> 'destination_id')::uuid)
          returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.moment_json(cur));
        elsif v_base is null and private.moment_matches(cur, p) then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.moment_json(cur));
        elsif cur.updated_at is distinct from v_base or cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.moment_json(cur));
        else
          update public.moments set title = p ->> 'title', body = p ->> 'body',
            location = private.moment_point(p), place_name = p ->> 'place_name',
            occurred_at = (p ->> 'occurred_at')::timestamptz,
            tz = case when p ? 'tz' then p ->> 'tz' else cur.tz end,
            tags = coalesce(array(select jsonb_array_elements_text(p -> 'tags')), '{}'),
            destination_id = (p ->> 'destination_id')::uuid
          where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.moment_json(cur));
        end if;
      elsif v_op = 'delete' then
        if not v_found then res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', null);
        elsif cur.deleted_at is not null then
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.moment_json(cur));
        elsif cur.updated_at is distinct from v_base then
          res := jsonb_build_object('id', v_id, 'status', 'conflict', 'row', private.moment_json(cur));
        else
          update public.moments set deleted_at = now() where id = v_id returning * into cur;
          res := jsonb_build_object('id', v_id, 'status', 'ok', 'row', private.moment_json(cur));
        end if;
      else
        raise exception 'Unknown op "%".', v_op using errcode = '22023';
      end if;
    exception when others then
      res := jsonb_build_object('id', item ->> 'id', 'status', 'rejected',
        'reason', case when sqlstate = '23505' then 'This id is already in use.'
                       when sqlstate = '23514' then 'Some details of this Moment are not valid.'
                       when sqlstate = '42501' then 'That place is not yours, or no longer exists.'
                       else sqlerrm end);
    end;
    results := results || jsonb_build_array(res);
  end loop;
  return results;
end $$;
