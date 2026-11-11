-- Wandering — where testers download the Android test app (friends beta, 11 Nov 2026).
--
-- A public bucket holding only the test app file, at a long random path that is shared by link
-- (scripts/publish-test-app.mjs). Nobody can list the bucket or upload to it: there are no policies
-- for signed-in or anonymous users, so only the service role (the publish script) writes here.
-- No personal data is ever stored in it.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('downloads', 'downloads', true, 157286400,
        array['application/vnd.android.package-archive'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
