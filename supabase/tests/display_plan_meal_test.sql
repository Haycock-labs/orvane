-- Plan meals from the display (migration 047). Run on a SCRATCH database after ALL migrations (one transaction, rolled back).
\set ON_ERROR_STOP 1
begin;
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'amy@example.com'), ('bbbbbbbb-0000-4000-8000-00000000000b', 'ben@example.com'),
  ('cccccccc-0000-4000-8000-00000000000c', 'cat@example.com') on conflict do nothing;
insert into public.entitlements (user_id, plan, status, source) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'premium', 'active', 'manual')
  on conflict (user_id) do update set plan = 'premium', status = 'active', source = 'manual', current_period_end = null;
do $t$
declare
  A uuid := 'aaaaaaaa-0000-4000-8000-00000000000a'; B uuid := 'bbbbbbbb-0000-4000-8000-00000000000b'; C uuid := 'cccccccc-0000-4000-8000-00000000000c';
  cid uuid; T text := 'display-secret-token-0123456789abcdefABCDEF'; code text; r jsonb; v record; d date := current_date;
begin
  insert into public.circles (created_by) values (A) returning id into cid;
  insert into public.circle_members (circle_id, user_id) values (cid, A), (cid, B);
  insert into public.meals (user_id, id, kind, title, day, slot, circle_id) values
    (B, '00000000-0000-4000-8000-0000000047b1', 'plan', 'Fish pie', d + 1, 'dinner', cid),
    (C, '00000000-0000-4000-8000-0000000047c1', 'plan', 'Not ours', d, 'lunch', null);
  perform set_config('role', 'anon', true);
  assert public.display_plan_meal(T, d, 'dinner', 'Chilli') ->> 'error' = 'not_paired', 'unpaired refused';
  code := public.display_pair_start(T) ->> 'code';
  perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claim.sub', A::text, true);
  assert (public.display_pair_approve(code) ->> 'ok')::boolean, 'paired';
  perform set_config('role', 'anon', true);

  r := public.display_plan_meal(T, d, 'lunch', '  Ham   sandwiches ', 'Packed');
  assert r ->> 'action' = 'added', 'empty box (another family''s lunch ignored) → added: ' || r::text;
  perform set_config('role', 'postgres', true);
  select user_id, title, note, circle_id, kind into v from public.meals where id = (r ->> 'id')::uuid;
  assert v.user_id = A and v.title = 'Ham sandwiches' and v.note = 'Packed' and v.circle_id = cid and v.kind = 'plan', 'owner''s, tidy, note, shared';
  perform set_config('role', 'anon', true);
  r := public.display_plan_meal(T, d + 1, 'dinner', 'Roast chicken');
  assert r ->> 'action' = 'changed' and (r ->> 'id')::uuid = '00000000-0000-4000-8000-0000000047b1', 'partner''s shared tea changed, not a second one';
  perform set_config('role', 'postgres', true);
  assert (select title from public.meals where id = '00000000-0000-4000-8000-0000000047b1') = 'Roast chicken', 'title changed';
  perform set_config('role', 'anon', true);
  r := public.display_plan_meal(T, d + 1, 'dinner', '   ');
  assert r ->> 'action' = 'cleared', 'empty title clears';
  perform set_config('role', 'postgres', true);
  assert (select deleted_at is not null from public.meals where id = '00000000-0000-4000-8000-0000000047b1'), 'soft deleted';
  assert (select title from public.meals where id = '00000000-0000-4000-8000-0000000047c1') = 'Not ours', 'other family untouched';
  perform set_config('role', 'anon', true);
  assert public.display_plan_meal(T, d + 2, 'dinner', '') ->> 'action' = 'none', 'clearing an empty box does nothing';
  assert public.display_plan_meal(T, d, 'snack', 'Crisps') ->> 'error' = 'bad_slot', 'bad slot refused';
  assert public.display_plan_meal(T, d + 43, 'dinner', 'Later') ->> 'error' = 'bad_day', 'too far ahead refused';
  assert public.display_plan_meal(T, d - 2, 'dinner', 'Earlier') ->> 'error' = 'bad_day', 'too far back refused';
  assert public.display_plan_meal(T, d + 3, 'breakfast', repeat('x', 120)) ->> 'ok' = 'true', 'long title cut to 80';
  assert exists (select 1 from jsonb_array_elements(public.display_extra(T) -> 'meals') e where e ->> 'title' = 'Ham sandwiches'), 'display sees it';
  perform set_config('role', 'postgres', true); update public.entitlements set plan = 'free' where user_id = A; perform set_config('role', 'anon', true);
  assert public.display_plan_meal(T, d, 'dinner', 'Chilli') ->> 'error' = 'not_premium', 'Premium only';
  raise notice 'display_plan_meal_test: all passed';
end $t$;
rollback;
