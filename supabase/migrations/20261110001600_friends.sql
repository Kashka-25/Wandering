-- Wandering — Social Wandering, friends (Phase 4a; PRODUCT_SPEC F-1..F-5; DATABASE_SCHEMA §6;
-- PRIVACY_MODEL §1–3). Builds on the friendships, blocks and predicates of 20261104000300.
--
-- * Finding people by handle or name, never across a block, rate-limited.
-- * The friends list with requests both ways.
-- * Friend groups: owner-only; members never learn which groups they're in. Membership needs an
--   accepted friendship and ends with it (unfriend or block).
-- * Reports, for moderation by the service role.
-- Friendship never implies location access (F-2): that needs a sharing session (Phase 4b).

-- ---------------------------------------------------------------------------
-- Finding people
-- ---------------------------------------------------------------------------
create function private.relation(me uuid, other uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when f.status = 'accepted' then 'friends'
                when f.requested_by = me then 'requested'
                else 'incoming' end
    from public.friendships f
    where f.user_low = least(me, other) and f.user_high = greatest(me, other)), 'none');
$$;
revoke all on function private.relation(uuid, uuid) from public, anon, authenticated;

create function private.person_json(me uuid, p public.profiles)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'handle', p.handle, 'display_name', p.display_name,
    'avatar_updated_at', p.avatar_updated_at, 'relation', private.relation(me, p.id));
$$;
revoke all on function private.person_json(uuid, public.profiles) from public, anon, authenticated;

-- Up to 20 people whose handle starts with, or name contains, the search (at least 2 characters).
create function public.search_people(q text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  term text := lower(trim(coalesce(q, '')));
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if char_length(term) < 2 or char_length(term) > 60 then return '[]'::jsonb; end if;
  term := ltrim(term, '@');
  return coalesce((
    select jsonb_agg(private.person_json(me, p) order by (p.handle = term) desc,
                     (p.handle like term || '%') desc, p.display_name)
    from (
      select * from public.profiles p
      where p.id <> me and p.deleted_at is null and not private.is_blocked(me, p.id)
        and (p.handle like replace(replace(term, '%', ''), '_', '\_') || '%'
             or lower(p.display_name) like '%' || replace(replace(term, '%', ''), '_', '\_') || '%')
      order by (p.handle = term) desc, p.display_name
      limit 20
    ) p
  ), '[]'::jsonb);
end $$;
-- Volatile wrapper: counts the search against a per-person limit (PRIVACY_MODEL T12).
create function public.find_people(q text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not private.consume_rate_limit(auth.uid(), 'find_people', 240, interval '1 hour') then
    raise exception 'Too many searches. Please try again later.' using errcode = 'P0001';
  end if;
  return public.search_people(q);
end $$;
revoke all on function public.search_people(text) from public, anon, authenticated;
revoke all on function public.find_people(text) from public, anon;
grant execute on function public.find_people(text) to authenticated;

-- One person's basics and how you're connected (for a profile card). Hidden across a block.
create function public.person(other uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.person_json(auth.uid(), p)
  from public.profiles p
  where p.id = other and p.deleted_at is null and auth.uid() is not null
    and not private.is_blocked(auth.uid(), p.id);
$$;
revoke all on function public.person(uuid) from public, anon;
grant execute on function public.person(uuid) to authenticated;

-- Your friends, and requests both ways, with their basics.
create function public.my_friends()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'friends', coalesce((select jsonb_agg(x.j order by x.j ->> 'display_name') from (
      select private.person_json(me, p) || jsonb_build_object('since', f.accepted_at) as j
      from public.friendships f
      join public.profiles p on p.id = case when f.user_low = me then f.user_high else f.user_low end
      where me in (f.user_low, f.user_high) and f.status = 'accepted' and p.deleted_at is null) x), '[]'),
    'incoming', coalesce((select jsonb_agg(x.j order by x.j ->> 'requested_at' desc) from (
      select private.person_json(me, p) || jsonb_build_object('requested_at', f.created_at) as j
      from public.friendships f
      join public.profiles p on p.id = f.requested_by
      where me in (f.user_low, f.user_high) and f.status = 'pending' and f.requested_by <> me
        and p.deleted_at is null) x), '[]'),
    'outgoing', coalesce((select jsonb_agg(x.j order by x.j ->> 'requested_at' desc) from (
      select private.person_json(me, p) || jsonb_build_object('requested_at', f.created_at) as j
      from public.friendships f
      join public.profiles p on p.id = case when f.user_low = me then f.user_high else f.user_low end
      where me in (f.user_low, f.user_high) and f.status = 'pending' and f.requested_by = me
        and p.deleted_at is null) x), '[]'));
end $$;
revoke all on function public.my_friends() from public, anon;
grant execute on function public.my_friends() to authenticated;

-- People you've blocked (the profiles policy hides them, so their names come from here).
create function public.my_blocks()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'handle', p.handle,
    'display_name', p.display_name, 'blocked_at', b.created_at) order by b.created_at desc), '[]')
  from public.blocks b join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid();
$$;
revoke all on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

-- ---------------------------------------------------------------------------
-- Friend groups (owner-only)
-- ---------------------------------------------------------------------------
create table public.friend_groups (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(trim(name)) between 1 and 60),
  color      text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index friend_groups_owner on public.friend_groups (owner_id);
create trigger friend_groups_updated_at before update on public.friend_groups
  for each row execute function private.set_updated_at();

create table public.friend_group_members (
  group_id   uuid not null references public.friend_groups (id) on delete cascade,
  member_id  uuid not null references auth.users (id) on delete cascade,
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  added_at   timestamptz not null default now(),
  primary key (group_id, member_id)
);
create index friend_group_members_owner_member on public.friend_group_members (owner_id, member_id);

alter table public.friend_groups enable row level security;
alter table public.friend_groups force row level security;
alter table public.friend_group_members enable row level security;
alter table public.friend_group_members force row level security;
revoke all on table public.friend_groups, public.friend_group_members from anon, authenticated;
grant select, insert, delete on table public.friend_groups to authenticated;
grant update (name, color) on table public.friend_groups to authenticated;
grant select, insert, delete on table public.friend_group_members to authenticated;

create policy friend_groups_own on public.friend_groups for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy friend_group_members_own on public.friend_group_members for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.friend_groups g where g.id = group_id and g.owner_id = (select auth.uid()))
    and private.are_friends((select auth.uid()), member_id));

-- Unfriending (or a block, which removes the friendship) ends group memberships both ways.
create function private.on_friendship_deleted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friend_group_members
  where (owner_id = old.user_low and member_id = old.user_high)
     or (owner_id = old.user_high and member_id = old.user_low);
  return old;
end $$;
revoke all on function private.on_friendship_deleted() from public, anon, authenticated;
create trigger friendships_after_delete after delete on public.friendships
  for each row execute function private.on_friendship_deleted();

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
create type public.report_status as enum ('open', 'reviewing', 'actioned', 'dismissed');

create table public.reports (
  id              uuid primary key default gen_random_uuid(),
  reporter_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  subject_user_id uuid references auth.users (id) on delete set null,
  subject_type    text not null check (subject_type in ('user', 'story', 'reply')),
  subject_id      uuid,
  reason          text not null check (reason in ('spam', 'harassment', 'impersonation', 'inappropriate', 'safety', 'other')),
  details         text check (char_length(details) <= 1000),
  status          public.report_status not null default 'open',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index reports_open on public.reports (status, created_at) where status in ('open', 'reviewing');
alter table public.reports enable row level security;
alter table public.reports force row level security;
revoke all on table public.reports from anon, authenticated;
grant select on table public.reports to authenticated;
create policy reports_select_own on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));

create function public.report_person(subject uuid, reason text, details text default null,
  subject_type text default 'user', subject_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); v_id uuid;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if subject is null or subject = me then
    raise exception 'That report could not be sent.' using errcode = 'P0001';
  end if;
  if not private.consume_rate_limit(me, 'report', 20, interval '1 day') then
    raise exception 'Too many reports today. Please try again tomorrow.' using errcode = 'P0001';
  end if;
  insert into public.reports (reporter_id, subject_user_id, subject_type, subject_id, reason, details)
  values (me, subject, subject_type, subject_id, reason, nullif(trim(details), ''))
  returning id into v_id;
  perform private.audit(me, 'user.reported', subject);
  return v_id;
end $$;
revoke all on function public.report_person(uuid, text, text, text, uuid) from public, anon;
grant execute on function public.report_person(uuid, text, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Export: groups join the JSON export (members as ids, which only their owner ever sees).
-- ---------------------------------------------------------------------------
alter function public.export_my_data() rename to export_my_data_3b;
alter function public.export_my_data_3b() set schema private;
revoke all on function private.export_my_data_3b() from public, anon;
grant execute on function private.export_my_data_3b() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_3b() || jsonb_build_object(
    'friend_groups', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'color', g.color,
        'members', coalesce((select jsonb_agg(m.member_id order by m.added_at)
                             from public.friend_group_members m where m.group_id = g.id), '[]'))
        order by g.created_at)
      from public.friend_groups g where g.owner_id = (select auth.uid())), '[]'),
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object('subject_type', r.subject_type, 'reason', r.reason,
        'details', r.details, 'status', r.status, 'created_at', r.created_at) order by r.created_at)
      from public.reports r where r.reporter_id = (select auth.uid())), '[]'));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
