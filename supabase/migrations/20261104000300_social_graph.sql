-- Wandering — Social Graph domain (part 1): blocks, friendships and the core
-- predicates is_blocked / are_friends.
-- Friendship never implies location access (PRODUCT_SPEC F-2). Friend groups
-- arrive in Phase 4. When they do, the block trigger below must also remove
-- group memberships.

-- ---------------------------------------------------------------------------
-- blocks
-- ---------------------------------------------------------------------------
create table public.blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on public.blocks (blocked_id);

alter table public.blocks enable row level security;
alter table public.blocks force row level security;

revoke all on table public.blocks from anon, authenticated;
grant select, insert, delete on table public.blocks to authenticated;

-- Only the blocker can see or remove their blocks. The blocked user never learns of them.
create policy blocks_select_own on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy blocks_insert_own on public.blocks
  for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy blocks_delete_own on public.blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- friendships: one row per pair, stored in canonical order (user_low < user_high).
-- Written only through the RPCs below.
-- ---------------------------------------------------------------------------
create table public.friendships (
  user_low     uuid not null references auth.users (id) on delete cascade,
  user_high    uuid not null references auth.users (id) on delete cascade,
  requested_by uuid not null,
  status       public.friendship_status not null default 'pending',
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  primary key (user_low, user_high),
  check (user_low < user_high),
  check (requested_by in (user_low, user_high)),
  check ((status = 'accepted') = (accepted_at is not null))
);
create index friendships_high on public.friendships (user_high);

alter table public.friendships enable row level security;
alter table public.friendships force row level security;

revoke all on table public.friendships from anon, authenticated;
grant select on table public.friendships to authenticated;

create policy friendships_select_party on public.friendships
  for select to authenticated
  using ((select auth.uid()) in (user_low, user_high));

-- ---------------------------------------------------------------------------
-- Predicates (PRIVACY_MODEL §2). SECURITY DEFINER so they can see rows that
-- the caller's RLS hides, such as a block placed *by the other person*.
-- They return only booleans.
-- ---------------------------------------------------------------------------
create function private.is_blocked(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

create function private.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select a is not null and b is not null and a <> b
    and exists (
      select 1 from public.friendships f
      where f.user_low = least(a, b) and f.user_high = greatest(a, b) and f.status = 'accepted'
    )
    and not private.is_blocked(a, b);
$$;

revoke all on function private.is_blocked(uuid, uuid) from public, anon;
revoke all on function private.are_friends(uuid, uuid) from public, anon;
grant execute on function private.is_blocked(uuid, uuid) to authenticated;
grant execute on function private.are_friends(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- profiles read policy. Basics are visible to signed-in users so friends can be
-- found, but never across a block in either direction. Anonymous users see nothing.
-- ---------------------------------------------------------------------------
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (deleted_at is null and not private.is_blocked((select auth.uid()), id))
  );

-- ---------------------------------------------------------------------------
-- A block removes the friendship immediately (PRIVACY_MODEL T5).
-- ---------------------------------------------------------------------------
create function private.on_block_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.friendships
  where user_low = least(new.blocker_id, new.blocked_id)
    and user_high = greatest(new.blocker_id, new.blocked_id);
  perform private.audit(new.blocker_id, 'user.blocked', new.blocked_id);
  return new;
end;
$$;
revoke all on function private.on_block_created() from public, anon, authenticated;

create trigger blocks_after_insert after insert on public.blocks
  for each row execute function private.on_block_created();

-- ---------------------------------------------------------------------------
-- Friend RPCs
-- ---------------------------------------------------------------------------

-- Sends a request. If the other person already asked you, this accepts their request.
-- A block (either way), a "nobody" request policy and an unknown user all give
-- the same generic error, so the caller cannot tell them apart.
create function public.send_friend_request(target uuid)
returns public.friendship_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  me       uuid := auth.uid();
  v_row    public.friendships;
  v_exists boolean;
  v_policy text;
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if target is null or target = me then
    raise exception 'Friend request could not be sent.' using errcode = 'P0001';
  end if;

  select s.friend_requests_from into v_policy
  from public.user_settings s
  join public.profiles p on p.id = s.user_id and p.deleted_at is null
  where s.user_id = target;

  select * into v_row from public.friendships
  where user_low = least(me, target) and user_high = greatest(me, target);
  v_exists := found;

  if v_policy is null or private.is_blocked(me, target)
     or (v_policy = 'nobody' and not (v_exists and v_row.requested_by = target)) then
    raise exception 'Friend request could not be sent.' using errcode = 'P0001';
  end if;

  if v_exists then
    if v_row.status = 'pending' and v_row.requested_by = target then
      update public.friendships set status = 'accepted', accepted_at = now()
      where user_low = v_row.user_low and user_high = v_row.user_high;
      perform private.audit(me, 'friend.accepted', target);
      return 'accepted';
    end if;
    return v_row.status;  -- already pending from me, or already friends: no-op
  end if;

  if not private.consume_rate_limit(me, 'friend_request', 30, interval '1 hour') then
    raise exception 'Too many friend requests. Please try again later.' using errcode = 'P0001';
  end if;

  insert into public.friendships (user_low, user_high, requested_by)
  values (least(me, target), greatest(me, target), me);
  return 'pending';
end;
$$;

-- Accept or decline a pending request sent *to* the caller.
create function public.respond_friend_request(requester uuid, accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  if accept then
    update public.friendships set status = 'accepted', accepted_at = now()
    where user_low = least(me, requester) and user_high = greatest(me, requester)
      and status = 'pending' and requested_by = requester;
    if not found then
      raise exception 'No pending request from this person.' using errcode = 'P0002';
    end if;
    perform private.audit(me, 'friend.accepted', requester);
  else
    delete from public.friendships
    where user_low = least(me, requester) and user_high = greatest(me, requester)
      and status = 'pending' and requested_by = requester;
    if not found then
      raise exception 'No pending request from this person.' using errcode = 'P0002';
    end if;
  end if;
end;
$$;

-- Unfriend, or cancel a request you sent. Either party may remove the row.
create function public.remove_friend(other uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  delete from public.friendships
  where user_low = least(me, other) and user_high = greatest(me, other);
end;
$$;

revoke all on function public.send_friend_request(uuid) from public, anon;
revoke all on function public.respond_friend_request(uuid, boolean) from public, anon;
revoke all on function public.remove_friend(uuid) from public, anon;
grant execute on function public.send_friend_request(uuid) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
