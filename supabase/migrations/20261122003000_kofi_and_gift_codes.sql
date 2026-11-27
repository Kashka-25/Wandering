-- Celestial Atlas membership through Ko-fi, and gift codes (Cassidy, 22 November 2026).
--
-- Ko-fi: a monthly Ko-fi membership. Ko-fi calls the kofi-webhook function on every payment (it never
-- says when a membership ends), so each payment extends access to 35 days after it was paid; if
-- payments stop, access lapses by itself. A payment is matched to the Wandering account with the same
-- email. Paid with another email? The person claims it in the app with the Ko-fi transaction id from
-- their receipt.
--
-- Gift codes: Cassidy makes them with `npm run celestial:gift` (service role only). Each gives one
-- person (or a few) free access for a set number of days. Only a hash of each code is stored.
--
-- While Wandering is shared as a direct download, an outside payment link is fine. On Google Play,
-- unlocking features in the app must go through Play Billing: the Ko-fi route stays for the
-- direct-download build only.

alter table public.entitlements drop constraint entitlements_source_check;
alter table public.entitlements add constraint entitlements_source_check
  check (source in ('play', 'tester', 'promo', 'kofi', 'gift'));

-- Gives (or extends) Celestial Atlas access until a moment. Extending keeps the later end date.
create function private.extend_celestial(p_user uuid, p_until timestamptz, p_source text, p_note text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  current_row public.entitlements;
begin
  select * into current_row from public.entitlements
  where user_id = p_user and product = 'celestial_atlas' and source = p_source and revoked_at is null
  order by expires_at desc nulls first limit 1;
  if found then
    if current_row.expires_at is null then return null; end if;  -- already open-ended
    update public.entitlements set expires_at = greatest(current_row.expires_at, p_until)
    where id = current_row.id;
    return greatest(current_row.expires_at, p_until);
  end if;
  insert into public.entitlements (user_id, product, source, expires_at, note)
  values (p_user, 'celestial_atlas', p_source, p_until, p_note);
  return p_until;
end $$;
revoke all on function private.extend_celestial(uuid, timestamptz, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ko-fi
-- ---------------------------------------------------------------------------
create table private.kofi_payments (
  message_id          text primary key check (char_length(message_id) between 1 and 100),
  kofi_transaction_id text not null check (char_length(kofi_transaction_id) between 1 and 100),
  email               text not null check (char_length(email) between 3 and 320),
  amount              numeric(12, 2),
  currency            text check (char_length(currency) <= 8),
  tier_name           text check (char_length(tier_name) <= 200),
  paid_at             timestamptz not null,
  received_at         timestamptz not null default now(),
  claimed_by          uuid references auth.users (id) on delete set null,
  claimed_at          timestamptz
);
create index kofi_payments_email on private.kofi_payments (lower(email)) where claimed_by is null;
create index kofi_payments_txn on private.kofi_payments (kofi_transaction_id);
revoke all on table private.kofi_payments from public, anon, authenticated;

-- One month of access for a payment, with a few days' grace for the next one to arrive.
create function private.kofi_until(p_paid_at timestamptz)
returns timestamptz language sql stable as $$ select p_paid_at + interval '35 days' $$;

-- The kofi-webhook function (service role) records a membership payment. Idempotent: Ko-fi retries
-- with the same message_id. Returns 'granted', 'unclaimed' (no account with that email yet), or
-- 'duplicate'.
create function public.record_kofi_payment(
  p_message_id text, p_transaction_id text, p_email text, p_amount numeric, p_currency text,
  p_tier text, p_paid_at timestamptz)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
begin
  insert into private.kofi_payments (message_id, kofi_transaction_id, email, amount, currency, tier_name, paid_at)
  values (p_message_id, p_transaction_id, lower(trim(p_email)), p_amount, p_currency, p_tier, p_paid_at)
  on conflict (message_id) do nothing;
  if not found then return 'duplicate'; end if;

  -- Old payment records aren't needed once their month has long passed.
  delete from private.kofi_payments where paid_at < now() - interval '400 days';

  select id into uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then return 'unclaimed'; end if;
  update private.kofi_payments set claimed_by = uid, claimed_at = now() where message_id = p_message_id;
  perform private.extend_celestial(uid, private.kofi_until(p_paid_at), 'kofi', 'Ko-fi membership');
  return 'granted';
end $$;
revoke all on function public.record_kofi_payment(text, text, text, numeric, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.record_kofi_payment(text, text, text, numeric, text, text, timestamptz)
  to service_role;

-- For someone who paid before making their Wandering account, with the same email: picks up their
-- unclaimed payments. Returns how many were claimed.
create function public.claim_my_kofi_payments()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  my_email text;
  p record;
  n integer := 0;
begin
  if uid is null then return 0; end if;
  select lower(email) into my_email from auth.users where id = uid;
  if my_email is null then return 0; end if;
  for p in select * from private.kofi_payments
           where claimed_by is null and lower(email) = my_email and paid_at > now() - interval '35 days'
  loop
    update private.kofi_payments set claimed_by = uid, claimed_at = now() where message_id = p.message_id;
    perform private.extend_celestial(uid, private.kofi_until(p.paid_at), 'kofi', 'Ko-fi membership');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.claim_my_kofi_payments() from public, anon;
grant execute on function public.claim_my_kofi_payments() to authenticated;

-- Paid with a different email: claim a payment with the Ko-fi transaction id from the receipt.
-- 'ok', 'not_found' (no such recent unclaimed payment) or 'slow_down' (too many tries today).
create table private.claim_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind    text not null check (kind in ('kofi', 'gift')),
  at      timestamptz not null default now()
);
create index claim_attempts_user on private.claim_attempts (user_id, kind, at);
revoke all on table private.claim_attempts from public, anon, authenticated;

create function private.too_many_attempts(p_user uuid, p_kind text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from private.claim_attempts where user_id = p_user and at < now() - interval '2 days';
  return (select count(*) from private.claim_attempts
          where user_id = p_user and kind = p_kind and at > now() - interval '24 hours') >= 10;
end $$;
revoke all on function private.too_many_attempts(uuid, text) from public, anon, authenticated;

create function public.claim_kofi_payment(p_transaction_id text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  p private.kofi_payments;
begin
  if uid is null then return 'not_found'; end if;
  if private.too_many_attempts(uid, 'kofi') then return 'slow_down'; end if;
  select * into p from private.kofi_payments
  where kofi_transaction_id = trim(p_transaction_id) and claimed_by is null
    and paid_at > now() - interval '35 days'
  order by paid_at desc limit 1;
  if not found then
    insert into private.claim_attempts (user_id, kind) values (uid, 'kofi');
    return 'not_found';
  end if;
  update private.kofi_payments set claimed_by = uid, claimed_at = now() where message_id = p.message_id;
  perform private.extend_celestial(uid, private.kofi_until(p.paid_at), 'kofi', 'Ko-fi membership');
  return 'ok';
end $$;
revoke all on function public.claim_kofi_payment(text) from public, anon;
grant execute on function public.claim_kofi_payment(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Gift codes
-- ---------------------------------------------------------------------------
create table private.gift_codes (
  code_hash  text primary key,
  days       integer not null check (days between 1 and 366),
  max_uses   integer not null default 1 check (max_uses between 1 and 100),
  uses       integer not null default 0,
  redeem_by  timestamptz not null,
  note       text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create table private.gift_redemptions (
  code_hash   text not null references private.gift_codes (code_hash) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  primary key (code_hash, user_id)
);
revoke all on table private.gift_codes, private.gift_redemptions from public, anon, authenticated;

-- Codes are compared without spaces, dashes or case: "wander-abcd-efgh" = "WANDERABCDEFGH".
create function private.gift_hash(p_code text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'sha256'), 'hex');
$$;
revoke all on function private.gift_hash(text) from public, anon, authenticated;

-- Server only (Cassidy's script): store a new code. Only its hash is kept.
create function public.create_gift_code(
  p_code text, p_days integer default 30, p_max_uses integer default 1,
  p_valid_days integer default 90, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if char_length(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) < 10 then
    raise exception 'Gift codes need at least 10 letters or digits';
  end if;
  insert into private.gift_codes (code_hash, days, max_uses, redeem_by, note)
  values (private.gift_hash(p_code), p_days, p_max_uses, now() + make_interval(days => p_valid_days), p_note);
  return 'created';
end $$;
revoke all on function public.create_gift_code(text, integer, integer, integer, text)
  from public, anon, authenticated;
grant execute on function public.create_gift_code(text, integer, integer, integer, text) to service_role;

-- A friend redeems a code. 'ok', 'invalid', 'used_up', 'expired', 'already' (this person used it),
-- or 'slow_down' (too many wrong tries today).
create function public.redeem_gift_code(p_code text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  g private.gift_codes;
begin
  if uid is null then return 'invalid'; end if;
  if private.too_many_attempts(uid, 'gift') then return 'slow_down'; end if;
  select * into g from private.gift_codes where code_hash = private.gift_hash(p_code) for update;
  if not found then
    insert into private.claim_attempts (user_id, kind) values (uid, 'gift');
    return 'invalid';
  end if;
  if exists (select 1 from private.gift_redemptions where code_hash = g.code_hash and user_id = uid) then
    return 'already';
  end if;
  if g.redeem_by < now() then return 'expired'; end if;
  if g.uses >= g.max_uses then return 'used_up'; end if;
  update private.gift_codes set uses = uses + 1 where code_hash = g.code_hash;
  insert into private.gift_redemptions (code_hash, user_id) values (g.code_hash, uid);
  perform private.extend_celestial(uid, now() + make_interval(days => g.days), 'gift', 'Gift code');
  return 'ok';
end $$;
revoke all on function public.redeem_gift_code(text) from public, anon;
grant execute on function public.redeem_gift_code(text) to authenticated;

-- When the signed-in person's Celestial Atlas access ends: null if open-ended or none.
create function public.celestial_access()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'member', public.has_entitlement('celestial_atlas'),
    'open_ended', exists (select 1 from public.entitlements e
                          where e.user_id = (select auth.uid()) and e.product = 'celestial_atlas'
                            and e.revoked_at is null and e.expires_at is null),
    'until', (select max(e.expires_at) from public.entitlements e
              where e.user_id = (select auth.uid()) and e.product = 'celestial_atlas'
                and e.revoked_at is null and e.expires_at > now()));
$$;
revoke all on function public.celestial_access() from public, anon;
grant execute on function public.celestial_access() to authenticated;
