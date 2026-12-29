-- Ko-fi membership payments and gift codes: only the server records payments and makes codes; a
-- payment unlocks the account with the same email (or a claim by transaction id); each monthly
-- payment extends access; codes are single-use, time-limited and stored only as hashes.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create schema tests;
grant usage on schema tests to authenticated;
create function tests.login_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Ana@Test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');

-- Nobody signed in can record a payment or make a gift code.
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select throws_ok($$ select public.record_kofi_payment('m0', 't0', 'b@test.local', 4, 'AUD', 'Celestial', now()) $$,
  '42501', null, 'a user cannot record a Ko-fi payment');
select throws_ok($$ select public.create_gift_code('FREEFOREVER123') $$,
  '42501', null, 'a user cannot make a gift code');

-- A Ko-fi payment with A's email (any case) unlocks A for 35 days.
reset role;
select is(public.record_kofi_payment('m1', 'txn-1', 'ana@test.local', 4, 'AUD', 'Celestial', now()),
  'granted', 'a payment with A''s email is matched to A');
select is(public.record_kofi_payment('m1', 'txn-1', 'ana@test.local', 4, 'AUD', 'Celestial', now()),
  'duplicate', 'Ko-fi retrying the same message does nothing more');
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is(public.has_entitlement('celestial_atlas'), true, 'A is a member');
select ok((public.celestial_access() ->> 'until')::timestamptz between now() + interval '34 days'
                                                                    and now() + interval '36 days',
  'until about 35 days from now');

-- The next monthly payment extends it.
reset role;
select is(public.record_kofi_payment('m2', 'txn-2', 'ana@test.local', 4, 'AUD', 'Celestial',
  now() + interval '30 days'), 'granted', 'the next month''s payment');
select is((select count(*)::int from public.entitlements
           where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' and source = 'kofi'), 1,
  'it extends the same membership');
select ok((select expires_at from public.entitlements
           where user_id = 'aaaaaaaa-0000-4000-8000-000000000001' and source = 'kofi')
          > now() + interval '60 days', 'to about 65 days from now');

-- A payment from an email with no account waits; B claims it with the transaction id.
select is(public.record_kofi_payment('m3', 'txn-3', 'someone-else@test.local', 4, 'AUD', 'Celestial', now()),
  'unclaimed', 'a payment from another email waits');
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is(public.claim_kofi_payment('txn-nope'), 'not_found', 'a wrong transaction id finds nothing');
select is(public.claim_kofi_payment('txn-3'), 'ok', 'B claims it with the right one');
select is(public.has_entitlement('celestial_atlas'), true, 'and B is a member');
select is(public.claim_kofi_payment('txn-3'), 'not_found', 'nobody can claim it twice');
select throws_ok($$ select count(*) from private.kofi_payments $$, '42501', null,
  'B cannot read the payment records (they hold emails)');

-- Someone who paid before signing up picks it up when they arrive.
reset role;
select is(public.record_kofi_payment('m4', 'txn-4', 'new@test.local', 4, 'AUD', 'Celestial', now()),
  'unclaimed', 'a payment before the account exists');
insert into auth.users (id, email) values ('cccccccc-0000-4000-8000-000000000003', 'new@test.local');
select tests.login_as('cccccccc-0000-4000-8000-000000000003');
select is(public.claim_my_kofi_payments(), 1, 'is picked up by the new account');
select is(public.has_entitlement('celestial_atlas'), true, 'which is now a member');

-- Gift codes.
reset role;
select is(public.create_gift_code('WANDER-GIFT-0001', 30, 1, 90, 'For Bea'), 'created', 'Cassidy makes a code');
select is((select count(*)::int from private.gift_codes where code_hash like 'WANDER%'), 0,
  'only a hash of it is stored');
select throws_ok($$ select public.create_gift_code('SHORT') $$, 'P0001', null, 'codes must be long enough to guess');
insert into auth.users (id, email) values ('dddddddd-0000-4000-8000-000000000004', 'd@test.local'),
                                          ('eeeeeeee-0000-4000-8000-000000000005', 'e@test.local');
select tests.login_as('dddddddd-0000-4000-8000-000000000004');
select is(public.redeem_gift_code('wander gift 0001'), 'ok', 'a friend redeems it, typed loosely');
select ok((public.celestial_access() ->> 'until')::timestamptz between now() + interval '29 days'
                                                                    and now() + interval '31 days',
  'for 30 days');
select is(public.redeem_gift_code('WANDER-GIFT-0001'), 'already', 'they cannot use it twice');
select tests.login_as('eeeeeeee-0000-4000-8000-000000000005');
select is(public.redeem_gift_code('WANDER-GIFT-0001'), 'used_up', 'a single-use code is then used up');
select is(public.has_entitlement('celestial_atlas'), false, 'so the second friend gets nothing');

-- Wrong guesses are limited.
select is(public.redeem_gift_code('NOT-A-REAL-CODE-' || g), 'invalid', 'a wrong code')
from generate_series(1, 10) g;
select is(public.redeem_gift_code('ANOTHER-WRONG-CODE'), 'slow_down', 'the 11th wrong try in a day is refused');

-- An expired code can't be redeemed.
reset role;
select public.create_gift_code('OLD-CODE-0000-01', 30, 5, 1);
update private.gift_codes set redeem_by = now() - interval '1 day' where code_hash = private.gift_hash('OLD-CODE-0000-01');
insert into auth.users (id, email) values ('ffffffff-0000-4000-8000-000000000006', 'f@test.local');
select tests.login_as('ffffffff-0000-4000-8000-000000000006');
select is(public.redeem_gift_code('OLD-CODE-0000-01'), 'expired', 'an expired code is refused');

select * from finish();
rollback;
