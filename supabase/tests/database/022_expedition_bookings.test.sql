-- Bookings and ticket files on expeditions (ADR 0018): bookings keep their shape, an older app can't
-- wipe them, ticket files sit in a private bucket in owner-only folders, metadata never points at a
-- missing file, and deleting an expedition deletes its tickets for cleanup.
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
create function tests.push_expedition(id uuid, base timestamptz, payload jsonb) returns jsonb language sql as $$
  select public.sync_push_expeditions(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', id, 'base_updated_at', base,
    'payload', jsonb_build_object('id', id, 'title', 'India, Bali, home') || payload))) -> 0
$$;
create function tests.doc(id uuid, expedition uuid, owner uuid, booking text, mime text default 'application/pdf')
returns jsonb language sql as $$
  select public.sync_push_expedition_documents(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', id, 'base_updated_at', null,
    'payload', jsonb_build_object('id', id, 'expedition_id', expedition, 'booking_id', booking,
      'file_name', 'e-ticket.pdf', 'mime_type', mime,
      'object_path', owner::text || '/' || id::text
                     || case mime when 'application/pdf' then '.pdf' else '.jpg' end,
      'bytes', 120000, 'position', 0)))) -> 0
$$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');

select is((select public from storage.buckets where id = 'private-documents'), false,
  'the ticket bucket is private');
select is((select allowed_mime_types from storage.buckets where id = 'private-documents'),
  array['application/pdf', 'image/jpeg'], 'the ticket bucket accepts only PDF and JPEG');

-- Bookings ------------------------------------------------------------------------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select is((tests.push_expedition('00000000-0000-7000-8000-0000000000e1', null, jsonb_build_object(
  'bookings', jsonb_build_array(jsonb_build_object(
    'id', 'b1', 'kind', 'flight', 'status', 'booked', 'title', 'Lisbon → Mumbai',
    'starts_at', '2026-12-11T08:15', 'ends_at', '2026-12-12T19:50', 'origin', 'LIS', 'destination', 'BOM',
    'provider', 'Etihad', 'reference', 'EY7K2Q', 'price_amount', 419, 'price_currency', 'EUR'))))) ->> 'status',
  'ok', 'A creates an expedition with a booking');
select is((select bookings -> 0 ->> 'reference' from public.expeditions
           where id = '00000000-0000-7000-8000-0000000000e1'), 'EY7K2Q', 'the booking is kept');
select is((select jsonb_array_length(r -> 'bookings') from (select jsonb_array_elements(public.sync_pull_expeditions()) r) x),
  1, 'the booking comes back on pull');

select is((tests.push_expedition('00000000-0000-7000-8000-0000000000e2', null, jsonb_build_object(
  'bookings', jsonb_build_array(jsonb_build_object('id', 'b1', 'kind', 'rocket', 'status', 'booked',
    'title', 'Moon'))))) ->> 'status', 'rejected', 'an unknown kind of booking is refused');
select is((tests.push_expedition('00000000-0000-7000-8000-0000000000e3', null, jsonb_build_object(
  'bookings', jsonb_build_array(jsonb_build_object('id', 'b1', 'kind', 'stay', 'status', 'booked',
    'title', 'Ubud', 'price_amount', 80))))) ->> 'status', 'rejected', 'a price without a currency is refused');
select is((tests.push_expedition('00000000-0000-7000-8000-0000000000e4', null, jsonb_build_object(
  'bookings', jsonb_build_array(
    jsonb_build_object('id', 'b1', 'kind', 'stay', 'status', 'idea', 'title', 'One'),
    jsonb_build_object('id', 'b1', 'kind', 'stay', 'status', 'idea', 'title', 'Two'))))) ->> 'status',
  'rejected', 'two bookings cannot share an id');
select is((tests.push_expedition('00000000-0000-7000-8000-0000000000e5', null, jsonb_build_object(
  'bookings', jsonb_build_array(jsonb_build_object('id', 'b1', 'kind', 'stay', 'status', 'idea',
    'title', 'Ubud', 'secret', 'x'))))) ->> 'status', 'rejected', 'unknown booking fields are refused');

-- An older app edits the expedition without knowing about bookings: they stay.
select is((tests.push_expedition('00000000-0000-7000-8000-0000000000e1',
  (select updated_at from public.expeditions where id = '00000000-0000-7000-8000-0000000000e1'),
  jsonb_build_object('title', 'India, Bali, home!'))) ->> 'status', 'ok', 'an older app saves a change');
select is((select jsonb_array_length(bookings) from public.expeditions
           where id = '00000000-0000-7000-8000-0000000000e1'), 1, 'and the bookings are untouched');

-- Ticket files --------------------------------------------------------------------------------
select is((tests.doc('00000000-0000-7000-8000-0000000000d1', '00000000-0000-7000-8000-0000000000e1',
  'aaaaaaaa-0000-4000-8000-000000000001', 'b1')) ->> 'status', 'rejected',
  'a ticket row is refused until its file has been uploaded');
select lives_ok($$ insert into storage.objects (bucket_id, name, owner_id)
                   values ('private-documents', 'aaaaaaaa-0000-4000-8000-000000000001/00000000-0000-7000-8000-0000000000d1.pdf',
                           'aaaaaaaa-0000-4000-8000-000000000001') $$,
  'A can upload a ticket into A''s own folder');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner_id)
                    values ('private-documents', 'bbbbbbbb-0000-4000-8000-000000000002/x.pdf',
                            'aaaaaaaa-0000-4000-8000-000000000001') $$,
  '42501', null, 'A cannot upload into B''s ticket folder');
select is((tests.doc('00000000-0000-7000-8000-0000000000d1', '00000000-0000-7000-8000-0000000000e1',
  'aaaaaaaa-0000-4000-8000-000000000001', 'b1')) ->> 'status', 'ok', 'A attaches the uploaded ticket');
select is((tests.doc('00000000-0000-7000-8000-0000000000d1', '00000000-0000-7000-8000-0000000000e1',
  'aaaaaaaa-0000-4000-8000-000000000001', 'b1')) ->> 'status', 'ok', 'a retried upload is accepted');
select is(jsonb_array_length(public.export_my_data() -> 'expedition_documents'), 1,
  'tickets are listed in the export');

-- B sees none of it ---------------------------------------------------------------------------
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from storage.objects where bucket_id = 'private-documents'
           and name like 'aaaaaaaa%'), 0, 'B cannot see A''s ticket files');
select is((select count(*)::int from public.expedition_documents), 0, 'B cannot see A''s ticket rows');
select is(jsonb_array_length(public.sync_pull_expedition_documents()), 0, 'B pulls none of them');
select lives_ok($$ insert into storage.objects (bucket_id, name, owner_id)
                   values ('private-documents', 'bbbbbbbb-0000-4000-8000-000000000002/00000000-0000-7000-8000-0000000000d9.pdf',
                           'bbbbbbbb-0000-4000-8000-000000000002') $$,
  'B can upload into B''s own folder');
select is((tests.doc('00000000-0000-7000-8000-0000000000d9', '00000000-0000-7000-8000-0000000000e1',
  'bbbbbbbb-0000-4000-8000-000000000002', null)) ->> 'status', 'rejected',
  'B cannot attach a ticket to A''s expedition');
select throws_ok($$ select public.media_cleanup_work() $$, '42501', null, 'users cannot ask for cleanup work');

-- Deleting the expedition deletes its tickets; cleanup then sees the file -----------------------
select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
update public.expeditions set deleted_at = now() where id = '00000000-0000-7000-8000-0000000000e1';
select ok((select deleted_at is not null from public.expedition_documents
           where id = '00000000-0000-7000-8000-0000000000d1'), 'deleting an expedition deletes its tickets');

reset role;
select is((select count(*)::int from jsonb_array_elements(public.media_cleanup_work() -> 'documents') d
           where d ->> 'path' like '%0000000000d1.pdf'), 1, 'the deleted ticket file is on the cleanup list');
select public.media_cleanup_done('{}', '{}', '{}', array['00000000-0000-7000-8000-0000000000d1']::uuid[]);
select ok((select file_removed_at is not null from public.expedition_documents
           where id = '00000000-0000-7000-8000-0000000000d1'), 'cleanup marks the file removed');

select * from finish();
rollback;
