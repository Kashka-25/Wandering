-- Wandering — user rights: JSON data export (v1) and account deletion with a 7-day grace period.
-- PRODUCT_SPEC A-4 / A-5, PRIVACY_MODEL §5.
--
-- Export v1 is generated on request by the signed-in user (SECURITY INVOKER, so RLS still
-- applies) and handed straight to the device. Nothing is stored on the server, so there is
-- no export file to expire. The ZIP export with GPX, GeoJSON and media (Phase 2+) will use
-- data_export_requests and an Edge Function.

-- ---------------------------------------------------------------------------
-- account_deletion_requests: at most one open request per user.
-- Written only through the RPCs below. The owner can read their own.
-- ---------------------------------------------------------------------------
create table public.account_deletion_requests (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null references auth.users (id) on delete cascade,
  requested_at  timestamptz not null default now(),
  scheduled_for timestamptz not null,
  cancelled_at  timestamptz,
  check (scheduled_for > requested_at)
);
create unique index account_deletion_requests_one_open
  on public.account_deletion_requests (owner_id) where cancelled_at is null;
create index account_deletion_requests_due
  on public.account_deletion_requests (scheduled_for) where cancelled_at is null;

alter table public.account_deletion_requests enable row level security;
alter table public.account_deletion_requests force row level security;

revoke all on table public.account_deletion_requests from anon, authenticated;
grant select on table public.account_deletion_requests to authenticated;

create policy account_deletion_requests_select_own on public.account_deletion_requests
  for select to authenticated
  using (owner_id = (select auth.uid()));

-- Returns the open request, creating one if needed. Repeated calls keep the original date,
-- so asking twice never pushes the deletion further away or brings it closer.
-- The profile is hidden from everyone else straight away (profiles_select checks deleted_at).
create function public.request_account_deletion()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me  uuid := auth.uid();
  req public.account_deletion_requests;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select * into req from public.account_deletion_requests
  where owner_id = me and cancelled_at is null;

  if not found then
    insert into public.account_deletion_requests (owner_id, scheduled_for)
    values (me, now() + interval '7 days')
    returning * into req;
    update public.profiles set deleted_at = now() where id = me;
    perform private.audit(me, 'account.deletion_requested', null,
      jsonb_build_object('scheduled_for', req.scheduled_for));
  end if;

  return jsonb_build_object('requested_at', req.requested_at, 'scheduled_for', req.scheduled_for);
end $$;

create function public.cancel_account_deletion()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  n  int;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  update public.account_deletion_requests set cancelled_at = now()
  where owner_id = me and cancelled_at is null;
  get diagnostics n = row_count;

  if n > 0 then
    update public.profiles set deleted_at = null where id = me;
    perform private.audit(me, 'account.deletion_cancelled', null);
  end if;
  return n > 0;
end $$;

revoke all on function public.request_account_deletion() from public, anon;
revoke all on function public.cancel_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;
grant execute on function public.cancel_account_deletion() to authenticated;

-- Deletes every account whose grace period has ended. Every owned row cascades from auth.users.
-- Audit rows survive without the person: actor_id is set null by its foreign key, and any
-- reference to them as a subject is removed here. Storage objects arrive with media in
-- Phase 2, and this function must remove them too.
create function private.purge_due_account_deletions()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  due uuid[];
begin
  select coalesce(array_agg(owner_id), '{}') into due
  from public.account_deletion_requests
  where cancelled_at is null and scheduled_for <= now();

  if cardinality(due) = 0 then
    return 0;
  end if;

  update public.audit_events set subject_id = null where subject_id = any (due);
  insert into public.audit_events (actor_id, event, meta)
  select null, 'account.deleted', '{}'::jsonb from unnest(due);
  delete from auth.users where id = any (due);
  return cardinality(due);
end $$;
revoke all on function private.purge_due_account_deletions() from public, anon, authenticated;

-- Hourly purge. pg_cron is preloaded on Supabase, both locally and hosted.
create extension if not exists pg_cron;
select cron.schedule(
  'wandering-purge-account-deletions',
  '17 * * * *',
  'select private.purge_due_account_deletions()'
);

-- ---------------------------------------------------------------------------
-- export_my_data: every row the caller owns, as one JSON document (format v1).
-- SECURITY INVOKER, with an explicit owner filter on top of RLS, so a friend's
-- profile (which RLS lets the caller read) is never included.
-- ---------------------------------------------------------------------------
create function public.export_my_data()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'format', 'wandering-export',
    'version', 1,
    'exported_at', now(),
    'account', jsonb_build_object('id', me, 'email', auth.jwt() ->> 'email'),
    'profile', (
      select to_jsonb(p) - 'avatar_media_id' from public.profiles p where p.id = me
    ),
    'settings', (
      select to_jsonb(s) from public.user_settings s where s.user_id = me
    ),
    'destinations', coalesce((
      select jsonb_agg(private.destination_json(d) order by d.created_at, d.id)
      from public.destinations d
      where d.owner_id = me and d.deleted_at is null
    ), '[]'::jsonb),
    'friends', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', case when f.user_low = me then f.user_high else f.user_low end,
        'status', f.status,
        'requested_by_me', f.requested_by = me,
        'created_at', f.created_at,
        'accepted_at', f.accepted_at
      ) order by f.created_at)
      from public.friendships f
      where me in (f.user_low, f.user_high)
    ), '[]'::jsonb),
    'blocked_user_ids', coalesce((
      select jsonb_agg(b.blocked_id order by b.created_at)
      from public.blocks b where b.blocker_id = me
    ), '[]'::jsonb),
    'account_deletion', (
      select jsonb_build_object('requested_at', r.requested_at, 'scheduled_for', r.scheduled_for)
      from public.account_deletion_requests r
      where r.owner_id = me and r.cancelled_at is null
    ),
    'activity_log', coalesce((
      select jsonb_agg(jsonb_build_object('event', a.event, 'at', a.created_at, 'meta', a.meta)
             order by a.created_at)
      from public.audit_events a where a.actor_id = me
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
