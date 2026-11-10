-- Wandering — meeting up (Phase 4e; PRODUCT_SPEC S-2, S-5, S-7, S-8; DATABASE_SCHEMA §7;
-- PRIVACY_MODEL T4, T8).
--
-- * Status message (S-7): a short line on a sharing session ("At the beach till 5"). Seen by the
--   same audience, gone when the session ends.
-- * Ask to meet (S-8): a message to a friend. It reveals nothing new: no position is attached, and
--   directions open in the phone's own maps app from what the friend already sees.
-- * Nearby friends (S-5): friends who share with you AND have turned on nearby discovery, within
--   your radius, as a rough distance only. You must have it on too. Your own position is used for
--   the comparison and never stored. Rate-limited (T4).

-- ---------------------------------------------------------------------------
-- Status message
-- ---------------------------------------------------------------------------
alter table public.location_sharing_sessions
  add column status_text text check (char_length(status_text) <= 80);

create or replace function private.session_json(s public.location_sharing_sessions)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'audience', s.audience, 'precision', s.precision,
    'started_at', s.started_at, 'expires_at', s.expires_at, 'status_text', s.status_text,
    'members', coalesce((select jsonb_agg(a.member_id) from public.location_sharing_audience a
                         where a.session_id = s.id and a.member_id is not null), '[]'),
    'groups', coalesce((select jsonb_agg(a.group_id) from public.location_sharing_audience a
                        where a.session_id = s.id and a.group_id is not null), '[]'));
$$;

-- Sets (or clears, with null or '') the status message on your current session.
create function public.set_sharing_status(status_text text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); s public.location_sharing_sessions;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if char_length(trim(coalesce(status_text, ''))) > 80 then
    raise exception 'Keep it to 80 characters.' using errcode = '22023';
  end if;
  update public.location_sharing_sessions
  set status_text = nullif(trim(coalesce(set_sharing_status.status_text, '')), '')
  where owner_id = me and stopped_at is null and (expires_at is null or expires_at > now())
  returning * into s;
  if not found then raise exception 'You’re not sharing right now.' using errcode = 'P0001'; end if;
  return private.session_json(s);
end $$;
revoke all on function public.set_sharing_status(text) from public, anon;
grant execute on function public.set_sharing_status(text) to authenticated;

-- Friends' positions now carry their status message.
create or replace function public.get_friend_locations()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'friend_id', l.owner_id, 'handle', p.handle, 'display_name', p.display_name,
      'avatar_updated_at', p.avatar_updated_at,
      'lat', extensions.st_y(l.location::extensions.geometry),
      'lng', extensions.st_x(l.location::extensions.geometry),
      'accuracy_m', l.accuracy_m, 'recorded_at', l.recorded_at, 'precision', s.precision,
      'expires_at', s.expires_at, 'status_text', s.status_text) order by p.display_name), '[]')
  from public.live_locations l
  join public.location_sharing_sessions s on s.id = l.session_id
  join public.profiles p on p.id = l.owner_id and p.deleted_at is null
  where auth.uid() is not null and private.can_view_live_location(auth.uid(), l.owner_id);
$$;

-- ---------------------------------------------------------------------------
-- Ask to meet
-- ---------------------------------------------------------------------------
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('friend_request', 'friend_accepted', 'story_reaction', 'story_reply',
                  'meet_request', 'meet_reply'));

create function public.ask_to_meet(friend uuid, message text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not private.are_friends(me, friend) then
    raise exception 'You can ask only friends to meet.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(message, ''))) > 140 then
    raise exception 'Keep it to 140 characters.' using errcode = '22023';
  end if;
  if not private.consume_rate_limit(me, 'ask_to_meet', 20, interval '1 hour') then
    raise exception 'That’s a lot of invitations. Try again a little later.' using errcode = 'P0001';
  end if;
  perform private.notify(friend, 'meet_request', me, 'user', me,
    jsonb_build_object('message', nullif(trim(coalesce(message, '')), '')));
end $$;
revoke all on function public.ask_to_meet(uuid, text) from public, anon;
grant execute on function public.ask_to_meet(uuid, text) to authenticated;

-- Answer an invitation: 'on_my_way', 'later' or 'not_now'. Only someone who asked you can be answered.
create function public.answer_meet(friend uuid, answer text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if answer not in ('on_my_way', 'later', 'not_now') then
    raise exception 'Choose an answer.' using errcode = '22023';
  end if;
  if not private.are_friends(me, friend) or not exists (
       select 1 from public.notifications n
       where n.recipient_id = me and n.actor_id = friend and n.type = 'meet_request'
         and n.created_at > now() - interval '1 day') then
    raise exception 'There’s no invitation from them to answer.' using errcode = 'P0001';
  end if;
  perform private.notify(friend, 'meet_reply', me, 'user', me, jsonb_build_object('answer', answer));
end $$;
revoke all on function public.answer_meet(uuid, text) from public, anon;
grant execute on function public.answer_meet(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Nearby friends
-- ---------------------------------------------------------------------------
create function private.distance_bucket(m double precision)
returns text language sql immutable set search_path = '' as $$
  select case when m < 500 then 'under 500 m' when m < 1000 then 'under 1 km'
              when m < 2000 then 'under 2 km' when m < 5000 then 'under 5 km'
              when m < 10000 then 'under 10 km' else 'under 20 km' end;
$$;

-- Friends near the given point (yours, not stored), as rough distances, nearest first.
create function public.nearby_friends(lat double precision, lng double precision)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  mine public.user_settings;
  here extensions.geography;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if lat is null or lng is null or abs(lat) > 90 or abs(lng) > 180 then
    raise exception 'That position is not valid.' using errcode = '22023';
  end if;
  select * into mine from public.user_settings where user_id = me;
  if not coalesce(mine.nearby_discovery_enabled, false) then return '[]'::jsonb; end if;
  if not private.consume_rate_limit(me, 'nearby_friends', 30, interval '1 hour') then
    raise exception 'Nearby friends will refresh a little later.' using errcode = 'P0001';
  end if;
  here := extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography;
  return coalesce((
    select jsonb_agg(jsonb_build_object('friend_id', x.owner_id, 'display_name', x.display_name,
             'handle', x.handle, 'avatar_updated_at', x.avatar_updated_at,
             'distance', private.distance_bucket(x.d)) order by x.d)
    from (
      select l.owner_id, p.display_name, p.handle, p.avatar_updated_at,
             extensions.st_distance(l.location, here) as d
      from public.live_locations l
      join public.profiles p on p.id = l.owner_id and p.deleted_at is null
      join public.user_settings s on s.user_id = l.owner_id and s.nearby_discovery_enabled
      where private.can_view_live_location(me, l.owner_id)
        and extensions.st_dwithin(l.location, here, least(greatest(mine.nearby_radius_m, 200), 20000))
    ) x), '[]'::jsonb);
end $$;
revoke all on function public.nearby_friends(double precision, double precision) from public, anon;
grant execute on function public.nearby_friends(double precision, double precision) to authenticated;
