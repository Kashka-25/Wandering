-- Wandering — Stories (Phase 4c; PRODUCT_SPEC ST-1..ST-5; ADR 0006; DATABASE_SCHEMA §8;
-- PRIVACY_MODEL §1, T6, §6 items 4–6).
--
-- * A Story is made on purpose, separately from anything private (ADR 0006): text and/or one
--   photo, an optional place name (words, never coordinates), an audience, and an end: 24 hours by
--   default, at most 7 days.
-- * Who may see it is decided at read time (can_view_story). Viewers read it only through
--   story_feed(), which never returns source_moment_id.
-- * Photos live in the private `story-media` bucket at `{author_id}/{story_id}.jpg`, re-encoded on
--   the phone (no EXIF or GPS). Storage lets a viewer fetch one only while can_view_story holds.
-- * Reactions and replies are private between the sender and the author.
-- * 24 hours after a Story ends, its rows are deleted; its photo is removed by media-cleanup.

create table public.social_stories (
  id               uuid primary key default gen_random_uuid(),
  author_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body             text check (char_length(body) <= 2000),
  place_label      text check (char_length(place_label) <= 120),
  has_photo        boolean not null default false,
  photo_ready_at   timestamptz,
  audience         public.audience_kind not null,
  source_moment_id uuid,
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null,
  deleted_at       timestamptz,
  media_removed_at timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '7 days 1 minute'),
  check (has_photo or char_length(trim(coalesce(body, ''))) > 0)
);
create index social_stories_author on public.social_stories (author_id, expires_at desc);
create index social_stories_live on public.social_stories (expires_at) where deleted_at is null;

create table public.story_audience (
  story_id  uuid not null references public.social_stories (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  member_id uuid references auth.users (id) on delete cascade,
  group_id  uuid references public.friend_groups (id) on delete cascade,
  check ((member_id is null) <> (group_id is null))
);
create index story_audience_story on public.story_audience (story_id);

create table public.story_reactions (
  story_id   uuid not null references public.social_stories (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  emoji      text not null check (emoji in ('❤️', '😍', '😂', '😮', '🙌', '🧭')),
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);

create table public.story_replies (
  id         uuid primary key default gen_random_uuid(),
  story_id   uuid not null references public.social_stories (id) on delete cascade,
  sender_id  uuid not null references auth.users (id) on delete cascade,
  body       text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index story_replies_story on public.story_replies (story_id, created_at);

alter table public.social_stories enable row level security;
alter table public.social_stories force row level security;
alter table public.story_audience enable row level security;
alter table public.story_audience force row level security;
alter table public.story_reactions enable row level security;
alter table public.story_reactions force row level security;
alter table public.story_replies enable row level security;
alter table public.story_replies force row level security;
revoke all on table public.social_stories, public.story_audience, public.story_reactions,
  public.story_replies from anon, authenticated;
-- Authors read their own rows; everything else goes through the functions below.
grant select on table public.social_stories, public.story_audience, public.story_reactions,
  public.story_replies to authenticated;
create policy stories_author on public.social_stories for select to authenticated
  using (author_id = (select auth.uid()));
create policy story_audience_author on public.story_audience for select to authenticated
  using (author_id = (select auth.uid()));
create policy story_reactions_parties on public.story_reactions for select to authenticated
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.social_stories s where s.id = story_id and s.author_id = (select auth.uid())));
create policy story_replies_parties on public.story_replies for select to authenticated
  using (sender_id = (select auth.uid()) or exists (
    select 1 from public.social_stories s where s.id = story_id and s.author_id = (select auth.uid())));

-- ---------------------------------------------------------------------------
-- Who may see a Story (PRIVACY_MODEL §2), at read time.
-- ---------------------------------------------------------------------------
create function private.can_view_story(viewer uuid, story uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.social_stories s
    where s.id = story and viewer is not null
      and (s.author_id = viewer
           or (s.deleted_at is null and s.expires_at > now()
               and private.are_friends(viewer, s.author_id)
               and (s.audience = 'all_friends'
                    or (s.audience = 'individuals' and exists (
                          select 1 from public.story_audience a where a.story_id = s.id and a.member_id = viewer))
                    or (s.audience = 'groups' and exists (
                          select 1 from public.story_audience a
                          join public.friend_group_members m on m.group_id = a.group_id and m.owner_id = s.author_id
                          where a.story_id = s.id and m.member_id = viewer))))));
$$;
revoke all on function private.can_view_story(uuid, uuid) from public, anon;
grant execute on function private.can_view_story(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Photos
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('story-media', 'story-media', false, 10485760, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- The story id in `{author}/{story}.jpg`, or null for anything else.
create function private.story_of_object(name text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return split_part(storage.filename(name), '.', 1)::uuid;
exception when others then
  return null;
end $$;

create policy story_media_select on storage.objects for select to authenticated
  using (bucket_id = 'story-media'
         and private.can_view_story((select auth.uid()), private.story_of_object(name)));
create policy story_media_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'story-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.social_stories s
                where s.id = private.story_of_object(name) and s.author_id = (select auth.uid())
                  and s.has_photo and s.deleted_at is null and s.expires_at > now()));

-- ---------------------------------------------------------------------------
-- Posting, reading, reacting, replying
-- ---------------------------------------------------------------------------
create function public.post_story(body text, place_label text, audience public.audience_kind,
  members uuid[] default '{}', groups uuid[] default '{}', hours integer default 24,
  with_photo boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); s public.social_stories;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if hours not in (24, 72, 168) then
    raise exception 'A Story lasts 1, 3 or 7 days.' using errcode = '22023';
  end if;
  if audience = 'individuals' and (members is null or cardinality(members) = 0)
     or audience = 'groups' and (groups is null or cardinality(groups) = 0) then
    raise exception 'Choose who can see it.' using errcode = '22023';
  end if;
  if audience = 'individuals' and exists (select 1 from unnest(members) m where not private.are_friends(me, m)) then
    raise exception 'You can share only with friends.' using errcode = '42501';
  end if;
  if audience = 'groups' and exists (select 1 from unnest(groups) g
       where not exists (select 1 from public.friend_groups fg where fg.id = g and fg.owner_id = me)) then
    raise exception 'You can share only with your own groups.' using errcode = '42501';
  end if;
  if not private.consume_rate_limit(me, 'post_story', 30, interval '1 day') then
    raise exception 'That’s a lot of Stories today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  insert into public.social_stories (author_id, body, place_label, has_photo, audience, expires_at)
  values (me, nullif(trim(body), ''), nullif(trim(place_label), ''), coalesce(with_photo, false), audience,
          now() + make_interval(hours => hours))
  returning * into s;
  if audience = 'individuals' then
    insert into public.story_audience (story_id, author_id, member_id) select s.id, me, m from unnest(members) m;
  elsif audience = 'groups' then
    insert into public.story_audience (story_id, author_id, group_id) select s.id, me, g from unnest(groups) g;
  end if;
  return jsonb_build_object('id', s.id, 'expires_at', s.expires_at,
    'photo_path', case when s.has_photo then me::text || '/' || s.id::text || '.jpg' end);
end $$;
revoke all on function public.post_story(text, text, public.audience_kind, uuid[], uuid[], integer, boolean) from public, anon;
grant execute on function public.post_story(text, text, public.audience_kind, uuid[], uuid[], integer, boolean) to authenticated;

-- After the photo is uploaded: the Story shows it from now on.
create function public.story_photo_ready(story uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.social_stories set photo_ready_at = now()
  where id = story and author_id = auth.uid() and has_photo and photo_ready_at is null
    and exists (select 1 from storage.objects o
                where o.bucket_id = 'story-media' and o.name = auth.uid()::text || '/' || story::text || '.jpg');
  if not found then raise exception 'That photo isn''t uploaded yet.' using errcode = 'P0001'; end if;
end $$;
revoke all on function public.story_photo_ready(uuid) from public, anon;
grant execute on function public.story_photo_ready(uuid) to authenticated;

create function public.delete_story(story uuid)
returns void language sql security definer set search_path = '' as $$
  update public.social_stories set deleted_at = now()
  where id = story and author_id = auth.uid() and deleted_at is null;
$$;
revoke all on function public.delete_story(uuid) from public, anon;
grant execute on function public.delete_story(uuid) to authenticated;

-- Stories you may see now (friends' and your own), newest first. Never source_moment_id.
create function public.story_feed()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'mine', s.author_id = auth.uid(),
      'author', jsonb_build_object('id', p.id, 'handle', p.handle, 'display_name', p.display_name,
                                   'avatar_updated_at', p.avatar_updated_at),
      'body', s.body, 'place_label', s.place_label,
      'photo_path', case when s.photo_ready_at is not null then s.author_id::text || '/' || s.id::text || '.jpg' end,
      'created_at', s.created_at, 'expires_at', s.expires_at,
      'my_reaction', (select r.emoji from public.story_reactions r where r.story_id = s.id and r.user_id = auth.uid()),
      'reactions', case when s.author_id = auth.uid()
                        then (select count(*) from public.story_reactions r where r.story_id = s.id) end,
      'replies', case when s.author_id = auth.uid()
                      then (select count(*) from public.story_replies r where r.story_id = s.id and r.deleted_at is null) end)
    order by s.created_at desc), '[]')
  from public.social_stories s
  join public.profiles p on p.id = s.author_id and p.deleted_at is null
  where auth.uid() is not null and s.deleted_at is null and s.expires_at > now()
    and (s.has_photo = false or s.photo_ready_at is not null or s.author_id = auth.uid())
    and private.can_view_story(auth.uid(), s.id);
$$;
revoke all on function public.story_feed() from public, anon;
grant execute on function public.story_feed() to authenticated;

-- React (or clear your reaction with null). Only to a Story you may see, never your own.
create function public.react_to_story(story uuid, emoji text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not private.can_view_story(me, story)
     or exists (select 1 from public.social_stories s where s.id = story and s.author_id = me) then
    raise exception 'That Story isn''t available.' using errcode = '42501';
  end if;
  if emoji is null then
    delete from public.story_reactions where story_id = story and user_id = me;
  else
    insert into public.story_reactions (story_id, user_id, emoji) values (story, me, emoji)
    on conflict (story_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
end $$;
revoke all on function public.react_to_story(uuid, text) from public, anon;
grant execute on function public.react_to_story(uuid, text) to authenticated;

create function public.reply_to_story(story uuid, body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); v_id uuid;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not private.can_view_story(me, story)
     or exists (select 1 from public.social_stories s where s.id = story and s.author_id = me) then
    raise exception 'That Story isn''t available.' using errcode = '42501';
  end if;
  if not private.consume_rate_limit(me, 'story_reply', 60, interval '1 hour') then
    raise exception 'Too many replies. Please try again later.' using errcode = 'P0001';
  end if;
  insert into public.story_replies (story_id, sender_id, body) values (story, me, trim(body))
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.reply_to_story(uuid, text) from public, anon;
grant execute on function public.reply_to_story(uuid, text) to authenticated;

-- A Story's reactions and replies: the author sees all; a viewer sees only their own.
create function public.story_activity(story uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with s as (select * from public.social_stories where id = story and private.can_view_story(auth.uid(), id))
  select jsonb_build_object(
    'reactions', coalesce((select jsonb_agg(jsonb_build_object('emoji', r.emoji,
        'who', jsonb_build_object('id', p.id, 'display_name', p.display_name)) order by r.created_at)
      from public.story_reactions r join s on s.id = r.story_id join public.profiles p on p.id = r.user_id
      where s.author_id = auth.uid() or r.user_id = auth.uid()), '[]'),
    'replies', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'body', r.body, 'created_at', r.created_at,
        'who', jsonb_build_object('id', p.id, 'display_name', p.display_name)) order by r.created_at)
      from public.story_replies r join s on s.id = r.story_id join public.profiles p on p.id = r.sender_id
      where r.deleted_at is null and (s.author_id = auth.uid() or r.sender_id = auth.uid())), '[]'));
$$;
revoke all on function public.story_activity(uuid) from public, anon;
grant execute on function public.story_activity(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Cleanup: an ended Story's photo goes to media-cleanup; 24 hours after it ends, its rows go.
-- ---------------------------------------------------------------------------
drop function public.media_cleanup_done(uuid[], uuid[]);

create or replace function public.media_cleanup_work(max_items integer default 200)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.object_path))
      from (select id, object_path from public.moment_photos
            where deleted_at is not null and file_removed_at is null
            order by deleted_at limit max_items) p), '[]'::jsonb),
    'stories', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'path', s.author_id::text || '/' || s.id::text || '.jpg'))
      from (select id, author_id from public.social_stories
            where has_photo and media_removed_at is null
              and (deleted_at is not null or expires_at <= now())
            order by expires_at limit max_items) s), '[]'::jsonb),
    'folders', coalesce((
      select jsonb_agg(f.owner_id) from (select owner_id from private.media_cleanup_folders
                                         order by queued_at limit 20) f), '[]'::jsonb));
$$;

create function public.media_cleanup_done(photo_ids uuid[], folder_owner_ids uuid[],
  story_ids uuid[] default '{}')
returns void language sql security definer set search_path = '' as $$
  update public.moment_photos set file_removed_at = now()
  where id = any (photo_ids) and deleted_at is not null and file_removed_at is null;
  update public.social_stories set media_removed_at = now()
  where id = any (story_ids) and media_removed_at is null;
  delete from private.media_cleanup_folders where owner_id = any (folder_owner_ids);
$$;
revoke all on function public.media_cleanup_work(integer) from public, anon, authenticated;
revoke all on function public.media_cleanup_done(uuid[], uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.media_cleanup_work(integer) to service_role;
grant execute on function public.media_cleanup_done(uuid[], uuid[], uuid[]) to service_role;

create function private.purge_ended_stories()
returns integer language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
  delete from public.social_stories
  where coalesce(deleted_at, expires_at) < now() - interval '24 hours'
    and (not has_photo or photo_ready_at is null or media_removed_at is not null);
  get diagnostics removed = row_count;
  return removed;
end $$;
revoke all on function private.purge_ended_stories() from public, anon, authenticated;
select cron.schedule('wandering-purge-stories', '23 * * * *', 'select private.purge_ended_stories()');

-- ---------------------------------------------------------------------------
-- Export: your Stories, reactions and replies.
-- ---------------------------------------------------------------------------
alter function public.export_my_data() rename to export_my_data_4b;
alter function public.export_my_data_4b() set schema private;
revoke all on function private.export_my_data_4b() from public, anon;
grant execute on function private.export_my_data_4b() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_4b() || jsonb_build_object(
    'stories', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'body', s.body,
        'place_label', s.place_label, 'has_photo', s.has_photo, 'audience', s.audience,
        'created_at', s.created_at, 'expires_at', s.expires_at, 'deleted_at', s.deleted_at) order by s.created_at)
      from public.social_stories s where s.author_id = (select auth.uid())), '[]'),
    'story_reactions_sent', coalesce((select jsonb_agg(jsonb_build_object('story_id', r.story_id,
        'emoji', r.emoji, 'created_at', r.created_at) order by r.created_at)
      from public.story_reactions r where r.user_id = (select auth.uid())), '[]'),
    'story_replies_sent', coalesce((select jsonb_agg(jsonb_build_object('story_id', r.story_id,
        'body', r.body, 'created_at', r.created_at) order by r.created_at)
      from public.story_replies r where r.sender_id = (select auth.uid())), '[]'));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
