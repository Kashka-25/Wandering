-- Premium access (proposal §7) and "Ask the atlas" (§9.1).
--
-- entitlements: who has which paid product. People can read their own rows; only the server writes
-- them (Google Play verification in Stage F, or a tester grant by hand). Granting works for testers
-- now:  select public.grant_entitlement('<user id>', 'celestial_atlas', 'tester');
--
-- private.atlas_questions: when each question to the atlas was asked (never the question or the
-- answer), to keep a daily limit. Rows older than two days are removed as new questions come in.

create table public.entitlements (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  product    text not null check (product in ('celestial_atlas')),
  source     text not null check (source in ('play', 'tester', 'promo')),
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  note       text check (char_length(note) <= 200)
);
create index entitlements_user on public.entitlements (user_id, product);

alter table public.entitlements enable row level security;
alter table public.entitlements force row level security;
revoke all on table public.entitlements from anon, authenticated;
grant select on table public.entitlements to authenticated;
create policy entitlements_select_own on public.entitlements
  for select to authenticated using (user_id = (select auth.uid()));

-- Does the signed-in person have this product right now?
create function public.has_entitlement(p_product text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.entitlements e
    where e.user_id = (select auth.uid()) and e.product = p_product
      and e.revoked_at is null and (e.expires_at is null or e.expires_at > now()));
$$;
revoke all on function public.has_entitlement(text) from public, anon;
grant execute on function public.has_entitlement(text) to authenticated;

-- Server only: give someone a product (a tester, a promotion, or a verified purchase).
create function public.grant_entitlement(
  p_user uuid, p_product text, p_source text default 'tester',
  p_expires timestamptz default null, p_note text default null)
returns bigint language sql security definer set search_path = '' as $$
  insert into public.entitlements (user_id, product, source, expires_at, note)
  values (p_user, p_product, p_source, p_expires, p_note)
  returning id;
$$;
revoke all on function public.grant_entitlement(uuid, text, text, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.grant_entitlement(uuid, text, text, timestamptz, text) to service_role;

-- Server only: end someone's access (a refund, a lapsed subscription, a tester leaving).
create function public.revoke_entitlement(p_user uuid, p_product text)
returns integer language sql security definer set search_path = '' as $$
  with ended as (
    update public.entitlements set revoked_at = now()
    where user_id = p_user and product = p_product and revoked_at is null
    returning 1)
  select count(*)::int from ended;
$$;
revoke all on function public.revoke_entitlement(uuid, text) from public, anon, authenticated;
grant execute on function public.revoke_entitlement(uuid, text) to service_role;

-- Ask the atlas: a daily limit, counted without keeping what was asked.
create table private.atlas_questions (
  user_id  uuid not null references auth.users (id) on delete cascade,
  asked_at timestamptz not null default now()
);
create index atlas_questions_user on private.atlas_questions (user_id, asked_at);
revoke all on table private.atlas_questions from public, anon, authenticated;

-- Called by the ask-atlas function as the signed-in person before asking the model.
-- 'ok' (counted), 'no_entitlement', or 'limit' (asked p_limit times in the last 24 hours).
create function public.note_atlas_question(p_limit integer default 20)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then return 'no_entitlement'; end if;
  if not exists (
    select 1 from public.entitlements e
    where e.user_id = uid and e.product = 'celestial_atlas'
      and e.revoked_at is null and (e.expires_at is null or e.expires_at > now())) then
    return 'no_entitlement';
  end if;
  delete from private.atlas_questions where user_id = uid and asked_at < now() - interval '2 days';
  if (select count(*) from private.atlas_questions
      where user_id = uid and asked_at > now() - interval '24 hours') >= least(greatest(p_limit, 1), 50) then
    return 'limit';
  end if;
  insert into private.atlas_questions (user_id) values (uid);
  return 'ok';
end $$;
revoke all on function public.note_atlas_question(integer) from public, anon;
grant execute on function public.note_atlas_question(integer) to authenticated;

-- "Export my data" lists entitlements too.
alter function public.export_my_data() rename to export_my_data_h;
alter function public.export_my_data_h() set schema private;
revoke all on function private.export_my_data_h() from public, anon;
grant execute on function private.export_my_data_h() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_h() || jsonb_build_object(
    'entitlements', coalesce((
      select jsonb_agg(to_jsonb(e) - 'user_id' order by e.granted_at)
      from public.entitlements e
      where e.user_id = (select auth.uid())
    ), '[]'::jsonb));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
