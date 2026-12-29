-- Hivora — Migration 042: the Android app's notifications (Firebase). NOT applied automatically.
--
-- The Android app saves its phone with register_push_subscription like a browser does, but its "endpoint" is the
-- Firebase token: 'fcm:<token>' (p256dh/auth are 'android'). This only lets that shape through; everything else is as
-- in 001 (own rows only, an endpoint moves to whoever signs in on that phone, user agent trimmed).
-- send-due-notifications / send-nudge / send-test-notification send 'fcm:' rows through Firebase (_shared/fcm.ts).
-- Reverse with supabase/migrations/042_android_push_ROLLBACK.sql.example

create or replace function public.register_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if p_endpoint is null or char_length(p_endpoint) not between 20 and 1000
     or not (p_endpoint ~ '^https://' or p_endpoint ~ '^fcm:[A-Za-z0-9_:-]{16,}$') then
    raise exception 'invalid endpoint';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> auth.uid();
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, coalesce(p_p256dh, ''), coalesce(p_auth, ''), left(coalesce(p_user_agent, ''), 300))
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
end;
$$;
revoke all on function public.register_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;
