-- Wandering — tester feedback (friends beta, 10 Nov 2026).
-- People testing Wandering can send a note from the app. It's private: only its sender can read it
-- back; the owner reads all feedback in the Supabase dashboard (service role). Never anything
-- automatic: no location, no device identifiers, just the words, the app version and the platform.

create table public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body        text not null check (char_length(trim(body)) between 1 and 4000),
  app_version text check (char_length(app_version) <= 40),
  platform    text check (platform in ('android', 'ios', 'web')),
  created_at  timestamptz not null default now()
);
create index feedback_created on public.feedback (created_at desc);

alter table public.feedback enable row level security;
alter table public.feedback force row level security;
revoke all on table public.feedback from anon, authenticated;
grant select on table public.feedback to authenticated;
create policy feedback_own on public.feedback for select to authenticated
  using (user_id = (select auth.uid()));

create function public.send_feedback(body text, app_version text default null, platform text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); v_id uuid;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not private.consume_rate_limit(me, 'feedback', 20, interval '1 day') then
    raise exception 'Thanks for all the feedback! Please send more tomorrow.' using errcode = 'P0001';
  end if;
  insert into public.feedback (user_id, body, app_version, platform)
  values (me, trim(body), left(app_version, 40), platform)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.send_feedback(text, text, text) from public, anon;
grant execute on function public.send_feedback(text, text, text) to authenticated;

-- Export: your feedback.
alter function public.export_my_data() rename to export_my_data_4c;
alter function public.export_my_data_4c() set schema private;
revoke all on function private.export_my_data_4c() from public, anon;
grant execute on function private.export_my_data_4c() to authenticated;

create function public.export_my_data()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.export_my_data_4c() || jsonb_build_object(
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('body', f.body,
        'app_version', f.app_version, 'created_at', f.created_at) order by f.created_at)
      from public.feedback f where f.user_id = (select auth.uid())), '[]'));
$$;
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
