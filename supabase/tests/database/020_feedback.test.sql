-- Tester feedback: sent through a checked function, readable only by its sender, in the export.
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
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@test.local');

select tests.login_as('aaaaaaaa-0000-4000-8000-000000000001');
select ok(public.send_feedback('The calendar is lovely', '0.2.0 (2)', 'android') is not null, 'A sends feedback');
select is((select count(*)::int from public.feedback), 1, 'A reads it back');
select throws_ok($$ select public.send_feedback('   ') $$, '23514', null, 'empty feedback is refused');
select throws_ok($$ select public.send_feedback('x', null, 'blackberry') $$, '23514', null, 'platforms come from the list');
select throws_ok($$ insert into public.feedback (user_id, body) values ('aaaaaaaa-0000-4000-8000-000000000001', 'x') $$,
  '42501', null, 'feedback goes only through the function');
select is(jsonb_array_length(public.export_my_data() -> 'feedback'), 1, 'and is in A''s export');
select ok(public.send_feedback('Calendar hides behind keyboard', '0.2.0 (2)', 'android', 'bug') is not null,
  'feedback can say it''s a bug');
select throws_ok($$ select public.send_feedback('x', null, null, 'rant') $$, '23514', null, 'kinds come from the list');
select throws_ok($$ select public.feedback_to_forward('aaaaaaaa-0000-4000-8000-000000000001') $$, '42501', null,
  'only the server function can read notes to file in Notion');
select throws_ok($$ select public.feedback_forwarded(gen_random_uuid(), 'x') $$, '42501', null,
  'or mark them filed');
reset role;
-- The Edge Function only calls the two functions; it never reads the table itself.
create temp table bug_note as select id from public.feedback where kind = 'bug';
grant select on bug_note to service_role;
set local role service_role;
select is(jsonb_array_length(public.feedback_to_forward('aaaaaaaa-0000-4000-8000-000000000001')), 2,
  'the server function finds A''s two notes to file');
select public.feedback_forwarded((select id from bug_note), 'notion-page-1');
select is(jsonb_array_length(public.feedback_to_forward('aaaaaaaa-0000-4000-8000-000000000001')), 1,
  'a filed note isn''t filed again');
reset role;
select tests.login_as('bbbbbbbb-0000-4000-8000-000000000002');
select is((select count(*)::int from public.feedback), 0, 'B can''t read A''s feedback');

select * from finish();
rollback;
