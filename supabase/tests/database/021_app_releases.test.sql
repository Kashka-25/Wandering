-- The newest test build: anyone can read it (nothing personal), nobody but the service role writes it.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into public.app_releases (platform, version_code, version, url, notes)
values ('android', 3, '0.2.1', 'https://example.test/Wandering.apk', 'An update notice');

set local role anon;
select is((select version_code from public.app_releases where platform = 'android'), 3, 'anyone can see the newest version');
select throws_ok($$ update public.app_releases set url = 'https://evil.test/x.apk' $$, '42501', null,
  'nobody can change the download link');
reset role;
set local role authenticated;
select throws_ok($$ insert into public.app_releases (platform, version_code, version, url)
  values ('ios', 1, '0.1', 'https://example.test/x') $$, '42501', null, 'signed-in people can''t add releases');
reset role;
select throws_ok($$ insert into public.app_releases (platform, version_code, version, url)
  values ('ios', 1, '0.1', 'http://example.test/x') $$, '23514', null, 'download links are https');

select * from finish();
rollback;
