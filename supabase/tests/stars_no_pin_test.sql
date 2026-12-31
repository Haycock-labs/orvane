-- Kids' stars without the PIN (migration 044). Run on a SCRATCH database after ALL migrations (one transaction, rolled back).
\set ON_ERROR_STOP 1
begin;
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'amy@example.com'), ('cccccccc-0000-4000-8000-00000000000c', 'cat@example.com') on conflict do nothing;
insert into public.entitlements (user_id, plan, status, source) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'premium', 'active', 'manual')
  on conflict (user_id) do update set plan = 'premium', status = 'active', source = 'manual', current_period_end = null;
grant select, insert, update, delete on public.helpers to authenticated;
do $t$
declare
  A uuid := 'aaaaaaaa-0000-4000-8000-00000000000a'; C uuid := 'cccccccc-0000-4000-8000-00000000000c';
  T text := 'display-secret-token-0123456789abcdefABCDEF'; code text; r jsonb; kid uuid := '00000000-0000-4000-8000-0000000044c1';
  other uuid := '00000000-0000-4000-8000-0000000044c2';
begin
  perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claim.sub', A::text, true);
  insert into public.helpers (user_id, id, kind, name, goal, jobs) values (A, kid, 'child', 'Sam', 5, '["Brush teeth"]');
  perform set_config('request.jwt.claim.sub', C::text, true);
  insert into public.helpers (user_id, id, kind, name) values (C, other, 'child', 'Not ours');
  perform set_config('role', 'anon', true);
  code := public.display_pair_start(T) ->> 'code';
  perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claim.sub', A::text, true);
  assert (public.display_pair_approve(code) ->> 'ok')::boolean, 'paired';

  perform set_config('role', 'anon', true);
  r := public.display_helpers(T); assert r ->> 'star_pin' = 'false', 'display told: no PIN for stars: ' || r::text;
  r := public.display_give_star(T, null, kid, 'Kind', ''); assert (r ->> 'ok')::boolean, 'star with no PIN and no PIN set: ' || r::text;
  r := public.display_give_star(T, '', kid, 'Brush teeth', 'job'); assert (r ->> 'ok')::boolean and not (r ->> 'removed')::boolean, 'job ticked, no PIN';
  r := public.display_give_star(T, '', kid, 'Brush teeth', 'job'); assert (r ->> 'removed')::boolean, 'tapped again: unticked';
  r := public.display_give_star(T, '', other, 'Kind', ''); assert r ->> 'error' = 'no_child', 'still not another family''s child';
  r := public.display_give_star('wrong-token-0123456789abcdefghijklmnop', '', kid, 'Kind', ''); assert r ->> 'error' = 'not_paired', 'unpaired display refused';
  assert (public.display_helpers(T) -> 'kids') @> '[{"name":"Sam","stars":1}]', 'counted: ' || (public.display_helpers(T) -> 'kids')::text;

  -- Money still needs the PIN
  perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claim.sub', A::text, true);
  assert (public.money_display_set_pin('2468') ->> 'ok')::boolean, 'pin set';
  assert public.helpers_pin_status() ->> 'star_pin' = 'false', 'signed-in display told too';
  r := public.helpers_give_star_pin(null, kid, 'Helpful', ''); assert (r ->> 'ok')::boolean, 'signed in: star with no PIN';
  perform set_config('role', 'anon', true);
  r := public.display_money(T, '0000'); assert r ->> 'error' = 'wrong', 'Money still checks the PIN: ' || r::text;
  r := public.display_money(T, null); assert not coalesce((r ->> 'ok')::boolean, false), 'Money without a PIN: no figures';

  perform set_config('role', 'postgres', true); update public.entitlements set plan = 'free' where user_id = A; perform set_config('role', 'anon', true);
  assert public.display_give_star(T, '', kid, 'Kind', '') ->> 'error' = 'not_premium', 'still Premium only';
  raise notice 'stars_no_pin_test: all passed';
end $t$;
rollback;
