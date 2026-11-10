-- Wandering — in-app notifications (Phase 4d; DATABASE_SCHEMA §9; PRIVACY_MODEL T8, §6 item 8).
--
-- * Written only by triggers here: friend requests and acceptances, and reactions and replies to
--   your Stories. Never anything from personal data, and never a coordinate: a check keeps
--   location-like keys out of the payload.
-- * The recipient reads them and marks them read. Someone you've blocked (either way) never
--   appears. Kept 90 days.

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users (id) on delete cascade,
  type         text not null check (type in ('friend_request', 'friend_accepted', 'story_reaction', 'story_reply')),
  actor_id     uuid references auth.users (id) on delete cascade,
  subject_type text check (subject_type in ('user', 'story')),
  subject_id   uuid,
  payload      jsonb not null default '{}',
  read_at      timestamptz,
  created_at   timestamptz not null default now(),
  -- No coordinates, ever (T8).
  check (not (payload ?| array['lat', 'lng', 'latitude', 'longitude', 'location', 'coordinates', 'position']))
);
create index notifications_recipient on public.notifications (recipient_id, created_at desc);

alter table public.notifications enable row level security;
alter table public.notifications force row level security;
revoke all on table public.notifications from anon, authenticated;
grant select on table public.notifications to authenticated;
create policy notifications_own on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));

create function private.notify(recipient uuid, kind text, actor uuid, subject_type text, subject uuid,
  payload jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (recipient_id, type, actor_id, subject_type, subject_id, payload)
  select recipient, kind, actor, subject_type, subject, payload
  where recipient is not null and recipient is distinct from actor and not private.is_blocked(recipient, actor);
$$;
revoke all on function private.notify(uuid, text, uuid, text, uuid, jsonb) from public, anon, authenticated;

create function private.on_friendship_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform private.notify(case when new.requested_by = new.user_low then new.user_high else new.user_low end,
      'friend_request', new.requested_by, 'user', new.requested_by);
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status = 'pending' then
    perform private.notify(new.requested_by, 'friend_accepted',
      case when new.requested_by = new.user_low then new.user_high else new.user_low end, 'user',
      case when new.requested_by = new.user_low then new.user_high else new.user_low end);
    -- The request itself has been answered.
    delete from public.notifications
    where type = 'friend_request' and recipient_id in (new.user_low, new.user_high)
      and actor_id = new.requested_by;
  end if;
  return new;
end $$;
revoke all on function private.on_friendship_notify() from public, anon, authenticated;
create trigger friendships_notify after insert or update on public.friendships
  for each row execute function private.on_friendship_notify();

-- A declined or cancelled request leaves no notification behind.
create function private.on_friendship_unnotify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications
  where type in ('friend_request', 'friend_accepted')
    and ((recipient_id = old.user_low and actor_id = old.user_high)
         or (recipient_id = old.user_high and actor_id = old.user_low));
  return old;
end $$;
revoke all on function private.on_friendship_unnotify() from public, anon, authenticated;
create trigger friendships_unnotify after delete on public.friendships
  for each row execute function private.on_friendship_unnotify();

create function private.on_story_reaction_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify((select author_id from public.social_stories where id = new.story_id),
    'story_reaction', new.user_id, 'story', new.story_id, jsonb_build_object('emoji', new.emoji));
  return new;
end $$;
revoke all on function private.on_story_reaction_notify() from public, anon, authenticated;
create trigger story_reactions_notify after insert on public.story_reactions
  for each row execute function private.on_story_reaction_notify();

create function private.on_story_reply_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify((select author_id from public.social_stories where id = new.story_id),
    'story_reply', new.sender_id, 'story', new.story_id,
    jsonb_build_object('preview', left(new.body, 80)));
  return new;
end $$;
revoke all on function private.on_story_reply_notify() from public, anon, authenticated;
create trigger story_replies_notify after insert on public.story_replies
  for each row execute function private.on_story_reply_notify();

-- Your notifications, newest first, with who they're from.
create function public.my_notifications(max_rows integer default 50)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'type', n.type, 'subject_type', n.subject_type,
      'subject_id', n.subject_id, 'payload', n.payload, 'read', n.read_at is not null, 'created_at', n.created_at,
      'actor', case when p.id is null then null else jsonb_build_object('id', p.id, 'handle', p.handle,
        'display_name', p.display_name, 'avatar_updated_at', p.avatar_updated_at) end)
    order by n.created_at desc), '[]')
  from (select * from public.notifications
        where recipient_id = auth.uid() and (actor_id is null or not private.is_blocked(auth.uid(), actor_id))
        order by created_at desc limit least(greatest(coalesce(max_rows, 50), 1), 200)) n
  left join public.profiles p on p.id = n.actor_id and p.deleted_at is null;
$$;
revoke all on function public.my_notifications(integer) from public, anon;
grant execute on function public.my_notifications(integer) to authenticated;

create function public.unread_notifications()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.notifications
  where recipient_id = auth.uid() and read_at is null
    and (actor_id is null or not private.is_blocked(auth.uid(), actor_id));
$$;
revoke all on function public.unread_notifications() from public, anon;
grant execute on function public.unread_notifications() to authenticated;

create function public.mark_notifications_read()
returns void language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where recipient_id = auth.uid() and read_at is null;
$$;
revoke all on function public.mark_notifications_read() from public, anon;
grant execute on function public.mark_notifications_read() to authenticated;

create function private.purge_old_notifications()
returns integer language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
  delete from public.notifications where created_at < now() - interval '90 days';
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke all on function private.purge_old_notifications() from public, anon, authenticated;
select cron.schedule('wandering-purge-notifications', '47 4 * * *', 'select private.purge_old_notifications()');
