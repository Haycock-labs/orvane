-- 042 test: Android phones (fcm: tokens) can be saved like browsers. Scratch DB with every migration applied.
\set ON_ERROR_STOP 1
drop table if exists test_results;
create table test_results (name text, ok boolean, detail text);
grant all on test_results to authenticated;
create or replace function t_ok(n text, c boolean, d text default '') returns void language sql as $$ insert into test_results values (n, coalesce(c, false), d) $$;
grant execute on function t_ok(text, boolean, text) to authenticated;
create or replace function t_subs(e text, u uuid default null) returns int language sql security definer set search_path = '' as $$ select count(*)::int from public.push_subscriptions where (e is null or endpoint = e) and (u is null or user_id = u) $$;
grant execute on function t_subs(text, uuid) to authenticated;
truncate auth.users cascade;
insert into auth.users (id, email) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a@example.com'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b@example.com');
do $$
declare A uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; B uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; ok boolean; n int;
  tok text := 'fcm:dQw4w9WgXcQ:APA91bHPRgkF_example-token_0123456789';
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', A::text, true);
  perform public.register_push_subscription(tok, 'android', 'android', 'Hivora Android');
  n := t_subs(tok, A);
  perform t_ok('Android phone saved (fcm: token)', n = 1);
  perform public.register_push_subscription(tok, 'android', 'android', 'Hivora Android');
  n := t_subs(tok);
  perform t_ok('saving again doesn''t duplicate it', n = 1);
  perform public.register_push_subscription('https://fcm.googleapis.com/fcm/send/abcdefghijklmnop', 'k', 'a', 'Chrome');
  perform t_ok('browsers still saved as before', t_subs(null, A) = 2);
  foreach tok in array array['fcm:short', 'fcm:has spaces in it 0123456789', 'fcm:<script>alert(1)</script>xxxx', 'http://insecure.example.com/x', 'javascript:alert(12345678901234)'] loop
    begin perform public.register_push_subscription(tok, 'x', 'y', ''); ok := false; exception when others then ok := sqlerrm = 'invalid endpoint'; end;
    perform t_ok('refused: ' || tok, ok);
  end loop;
  -- another account signs in on the same phone: the phone moves to them
  perform set_config('request.jwt.claim.sub', B::text, true);
  perform public.register_push_subscription('fcm:dQw4w9WgXcQ:APA91bHPRgkF_example-token_0123456789', 'android', 'android', '');
  perform set_config('role', 'postgres', true);
  perform t_ok('same phone, new account: it moves (old owner no longer gets their notifications)',
    (select user_id from public.push_subscriptions where endpoint = 'fcm:dQw4w9WgXcQ:APA91bHPRgkF_example-token_0123456789') = B);
  perform set_config('role', 'anon', true);
  begin perform public.register_push_subscription('fcm:dQw4w9WgXcQ:APA91bHPRgkF_example-token_9999', 'a', 'a', ''); ok := false; exception when others then ok := true; end;
  perform set_config('role', 'postgres', true);
  perform t_ok('signed out: refused', ok);
end $$;
select (case when ok then 'PASS ' else 'FAIL ' end) || name || case when ok then '' else ' ' || coalesce(detail, '') end from test_results;
select count(*) filter (where ok) || '/' || count(*) || ' passed' from test_results;
