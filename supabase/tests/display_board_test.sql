-- Message board on the kitchen display (migration 045). Run on a SCRATCH database after ALL migrations (one transaction, rolled back).
\set ON_ERROR_STOP 1
begin;
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'amy@example.com'), ('bbbbbbbb-0000-4000-8000-00000000000b', 'ben@example.com'),
  ('cccccccc-0000-4000-8000-00000000000c', 'cat@example.com') on conflict do nothing;
insert into public.entitlements (user_id, plan, status, source) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'premium', 'active', 'manual')
  on conflict (user_id) do update set plan = 'premium', status = 'active', source = 'manual', current_period_end = null;
grant select, insert, update, delete on public.household_info to authenticated;
do $t$
declare
  A uuid := 'aaaaaaaa-0000-4000-8000-00000000000a'; B uuid := 'bbbbbbbb-0000-4000-8000-00000000000b'; C uuid := 'cccccccc-0000-4000-8000-00000000000c';
  cid uuid; T text := 'display-secret-token-0123456789abcdefABCDEF'; code text; r jsonb; v1 text; v2 text; n int;
  m1 uuid := '00000000-0000-4000-8000-0000000045b1'; m2 uuid := '00000000-0000-4000-8000-0000000045b2';
begin
  insert into public.circles (created_by) values (A) returning id into cid;
  insert into public.circle_members (circle_id, user_id) values (cid, A), (cid, B);
  perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claim.sub', A::text, true);
  insert into public.household_info (user_id, id, category, label, value, circle_id) values (A, m1, 'board', 'Good luck at school Sam', '', cid);   -- shared: allowed now
  perform set_config('request.jwt.claim.sub', B::text, true);
  select count(*) into n from public.household_info where id = m1; assert n = 1, 'partner sees the message';
  update public.household_info set label = 'Parcel coming today', updated_at = now() where id = m1;
  get diagnostics n = row_count; assert n = 1, 'partner can change it';
  insert into public.household_info (user_id, id, category, label, value, circle_id, updated_at) values (B, m2, 'board', 'Love you', '', cid, now() + interval '1 minute');
  perform set_config('request.jwt.claim.sub', C::text, true);
  select count(*) into n from public.household_info where category = 'board'; assert n = 0, 'another family can''t see it';
  begin insert into public.household_info (user_id, id, category, label, value, circle_id) values (C, gen_random_uuid(), 'board', 'x', '', cid); assert false, 'stranger shared into the circle';
  exception when insufficient_privilege or check_violation then null; end;

  perform set_config('role', 'anon', true);
  code := public.display_pair_start(T) ->> 'code';
  perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claim.sub', A::text, true);
  assert (public.display_pair_approve(code) ->> 'ok')::boolean, 'paired';
  perform set_config('role', 'anon', true);
  r := public.display_extra(T);
  assert jsonb_array_length(r -> 'board') = 2 and (r -> 'board' -> 0 ->> 'label') = 'Love you', 'display gets the messages, newest first: ' || (r -> 'board')::text;
  assert r ? 'stock' and r ? 'meals', 'stock and meals still there';
  v1 := public.display_version(T) ->> 'v';
  perform set_config('role', 'postgres', true); update public.household_info set synced_at = now() + interval '2 seconds', deleted_at = now() where id = m2; perform set_config('role', 'anon', true);
  v2 := public.display_version(T) ->> 'v';
  assert v1 <> v2, 'version changes when the message changes';
  assert jsonb_array_length(public.display_extra(T) -> 'board') = 1, 'cleared message gone';
  raise notice 'display_board_test: all passed';
end $t$;
rollback;
