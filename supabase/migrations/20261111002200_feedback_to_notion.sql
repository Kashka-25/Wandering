-- Wandering — tester feedback goes to Cassidy's Notion Build Notes (11 Nov 2026).
--
-- * Feedback gains a kind (a bug, an idea, something loved, other) so it reads well in Notion.
-- * The `feedback-to-notion` Edge Function files each new note into the Build Notes database
--   (Project = Wandering, Source = Beta feedback) with the Notion key held only on the server, and
--   records the Notion page here so nothing is filed twice. Anything that couldn't be filed is
--   retried the next time that person sends feedback.

alter table public.feedback
  add column kind text not null default 'other' check (kind in ('bug', 'idea', 'love', 'other')),
  add column notion_page_id text,
  add column forwarded_at timestamptz;

drop function public.send_feedback(text, text, text);
create function public.send_feedback(body text, app_version text default null, platform text default null,
  kind text default 'other')
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); v_id uuid;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not private.consume_rate_limit(me, 'feedback', 20, interval '1 day') then
    raise exception 'Thanks for all the feedback! Please send more tomorrow.' using errcode = 'P0001';
  end if;
  insert into public.feedback (user_id, body, app_version, platform, kind)
  values (me, trim(body), left(app_version, 40), platform, coalesce(kind, 'other'))
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.send_feedback(text, text, text, text) from public, anon;
grant execute on function public.send_feedback(text, text, text, text) to authenticated;

-- For the Edge Function (service role only): a person's notes not yet filed, with who sent them.
create function public.feedback_to_forward(sender uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'body', f.body, 'kind', f.kind,
      'app_version', f.app_version, 'platform', f.platform, 'created_at', f.created_at,
      'handle', p.handle, 'display_name', p.display_name) order by f.created_at), '[]')
  from public.feedback f left join public.profiles p on p.id = f.user_id
  where f.user_id = sender and f.forwarded_at is null and f.created_at > now() - interval '30 days';
$$;

create function public.feedback_forwarded(feedback_id uuid, page_id text)
returns void language sql security definer set search_path = '' as $$
  update public.feedback set notion_page_id = page_id, forwarded_at = now()
  where id = feedback_id and forwarded_at is null;
$$;

revoke all on function public.feedback_to_forward(uuid) from public, anon, authenticated;
revoke all on function public.feedback_forwarded(uuid, text) from public, anon, authenticated;
grant execute on function public.feedback_to_forward(uuid) to service_role;
grant execute on function public.feedback_forwarded(uuid, text) to service_role;
