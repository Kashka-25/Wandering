-- Wandering — place search (Phase 2b). The `geocode` Edge Function asks this before every
-- lookup, using the caller's own session, so only signed-in people can search and nobody can
-- run up the provider's quota. Nothing about the search itself is stored.

create function public.geocode_allowance()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- A burst limit for typing, and a daily ceiling. Only the time of the request is recorded.
  return private.consume_rate_limit(me, 'geocode.minute', 30, interval '1 minute')
     and private.consume_rate_limit(me, 'geocode.day', 1000, interval '1 day');
end $$;
revoke all on function public.geocode_allowance() from public, anon;
grant execute on function public.geocode_allowance() to authenticated;

-- ---------------------------------------------------------------------------
-- Rate-limit records are only needed for a day. Remove older ones every hour, and remove a
-- deleted account's records with the account (they carry its id, which is personal data).
-- ---------------------------------------------------------------------------
create function private.prune_rate_limit_events()
returns int
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from private.rate_limit_events where created_at < now() - interval '1 day' returning 1
  )
  select count(*)::int from gone;
$$;
revoke all on function private.prune_rate_limit_events() from public, anon, authenticated;

select cron.schedule(
  'wandering-prune-rate-limits',
  '41 * * * *',
  'select private.prune_rate_limit_events()'
);

create or replace function private.purge_due_account_deletions()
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
  delete from private.rate_limit_events where user_id = any (due);
  delete from auth.users where id = any (due);
  return cardinality(due);
end $$;
revoke all on function private.purge_due_account_deletions() from public, anon, authenticated;
