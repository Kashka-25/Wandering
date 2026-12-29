-- Wandering — bookings on the map (ADR 0020).
--
-- A booking may now say where its "from" and "to" are, so an expedition's map can draw the legs
-- you've booked: `origin_lat`/`origin_lng` and `destination_lat`/`destination_lng`, each pair
-- present together and in range. The app fills them from its built-in airport table, or from one
-- place search when the booking is saved. Everything else about the list is unchanged.

create or replace function private.valid_expedition_bookings(bookings jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare b jsonb;
begin
  if jsonb_typeof(bookings) <> 'array' or jsonb_array_length(bookings) > 60 then
    return false;
  end if;
  for b in select * from jsonb_array_elements(bookings) loop
    if jsonb_typeof(b) <> 'object'
       or char_length(coalesce(b ->> 'id', '')) not between 1 and 64
       or coalesce(b ->> 'kind', '') not in ('flight', 'stay', 'train', 'bus', 'ferry', 'car', 'activity', 'other')
       or coalesce(b ->> 'status', '') not in ('idea', 'to_book', 'booked', 'cancelled')
       or char_length(trim(coalesce(b ->> 'title', ''))) not between 1 and 200
       or coalesce(b ->> 'starts_at', '2000-01-01') !~ '^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$'
       or coalesce(b ->> 'ends_at', '2000-01-01') !~ '^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$'
       or char_length(coalesce(b ->> 'origin', '')) > 120
       or char_length(coalesce(b ->> 'destination', '')) > 120
       or char_length(coalesce(b ->> 'provider', '')) > 120
       or char_length(coalesce(b ->> 'reference', '')) > 64
       or char_length(coalesce(b ->> 'notes', '')) > 2000
       or (b ? 'price_amount') <> (b ? 'price_currency')
       or (b ? 'price_amount' and (jsonb_typeof(b -> 'price_amount') <> 'number'
                                   or (b ->> 'price_amount')::numeric < 0
                                   or (b ->> 'price_amount')::numeric >= 1e10))
       or (b ? 'price_currency' and coalesce(b ->> 'price_currency', '') !~ '^[A-Z]{3}$')
       or (b ? 'origin_lat') <> (b ? 'origin_lng')
       or (b ? 'destination_lat') <> (b ? 'destination_lng')
       or exists (select 1 from (values ('origin_lat', 90), ('origin_lng', 180),
                                        ('destination_lat', 90), ('destination_lng', 180)) v(k, lim)
                  where b ? v.k
                    and (jsonb_typeof(b -> v.k) <> 'number' or abs((b ->> v.k)::numeric) > v.lim))
       or exists (select 1 from jsonb_object_keys(b) k
                  where k not in ('id', 'kind', 'status', 'title', 'starts_at', 'ends_at', 'origin',
                                  'destination', 'provider', 'reference', 'price_amount', 'price_currency',
                                  'notes', 'origin_lat', 'origin_lng', 'destination_lat',
                                  'destination_lng')) then
      return false;
    end if;
  end loop;
  return (select count(distinct e ->> 'id') = jsonb_array_length(bookings)
          from jsonb_array_elements(bookings) e);
end $$;
