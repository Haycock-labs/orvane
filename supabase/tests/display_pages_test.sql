-- Kitchen display pages (migration 043). Run on a SCRATCH database after ALL migrations (one transaction, rolled back).
\set ON_ERROR_STOP 1
begin;
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'amy@example.com'), ('bbbbbbbb-0000-4000-8000-00000000000b', 'ben@example.com'),
  ('cccccccc-0000-4000-8000-00000000000c', 'cat@example.com') on conflict do nothing;
insert into public.entitlements (user_id, plan, status, source) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'premium', 'active', 'manual')
  on conflict (user_id) do update set plan = 'premium', status = 'active', source = 'manual', current_period_end = null;
do $t$
declare
  A uuid := 'aaaaaaaa-0000-4000-8000-00000000000a'; B uuid := 'bbbbbbbb-0000-4000-8000-00000000000b'; C uuid := 'cccccccc-0000-4000-8000-00000000000c';
  cid uuid; T text := 'display-secret-token-0123456789abcdefABCDEF'; code text; r jsonb; v1 text; v2 text;
  milk uuid := '00000000-0000-4000-8000-0000000043a1'; beans uuid := '00000000-0000-4000-8000-0000000043a2';
  theirs uuid := '00000000-0000-4000-8000-0000000043a3'; priv uuid := '00000000-0000-4000-8000-0000000043a4'; d date := public.dm_uk_today();
begin
  insert into public.circles (created_by) values (A) returning id into cid;
  insert into public.circle_members (circle_id, user_id) values (cid, A), (cid, B);
  insert into public.household_info (user_id, id, category, label, value, circle_id) values
    (A, milk, 'stock', 'Milk', '{"n":2,"c":"dairy"}', cid),
    (B, beans, 'stock', 'Beans', '{"n":4,"c":"tins"}', cid),       -- partner's, shared
    (B, priv, 'stock', 'Ben secret', '{"n":1,"c":"other"}', null),  -- partner's, not shared
    (C, theirs, 'stock', 'Not ours', '{"n":9,"c":"other"}', null),
    (A, gen_random_uuid(), 'note', 'Wifi', 'abc', null);
  insert into public.meals (user_id, id, kind, title, day, slot) values
    (A, gen_random_uuid(), 'plan', 'Soon', d + 10, 'dinner'), (A, gen_random_uuid(), 'plan', 'Too far', d + 60, 'dinner'),
    (A, gen_random_uuid(), 'plan', 'Old', d - 5, 'dinner');

  perform set_config('role', 'anon', true);
  r := public.display_extra(T); assert r ->> 'error' = 'not_paired', 'unpaired token refused';
  code := public.display_pair_start(T) ->> 'code';
  perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claim.sub', A::text, true);
  assert (public.display_pair_approve(code) ->> 'ok')::boolean, 'paired';
  perform set_config('role', 'anon', true);

  r := public.display_extra(T);
  assert (r ->> 'ok')::boolean, 'extra ok: ' || r::text;
  assert jsonb_array_length(r -> 'stock') = 2 and (r -> 'stock') @> '[{"label":"Milk"},{"label":"Beans"}]', 'own + shared stock only: ' || (r -> 'stock')::text;
  assert jsonb_array_length(r -> 'meals') = 1 and (r -> 'meals') @> '[{"title":"Soon"}]', 'meals in the window only: ' || (r -> 'meals')::text;

  v1 := public.display_version(T) ->> 'v';
  r := public.display_set_stock(T, B, beans, 3); assert (r ->> 'ok')::boolean, 'set shared stock: ' || r::text;
  perform set_config('role', 'postgres', true);
  assert (select value::jsonb from public.household_info where id = beans) = '{"n":3,"c":"tins"}'::jsonb, 'count set, aisle kept';
  update public.household_info set synced_at = now() + interval '1 second' where id = beans;   -- the sync trigger stamps this live
  perform set_config('role', 'anon', true);
  v2 := public.display_version(T) ->> 'v';
  assert v1 <> v2, 'version changes when stock changes';
  r := public.display_set_stock(T, B, priv, 0); assert r ->> 'error' = 'not_found', 'partner''s private stock refused';
  r := public.display_set_stock(T, C, theirs, 0); assert r ->> 'error' = 'not_found', 'another family refused';
  r := public.display_set_stock(T, A, milk, 1000); assert r ->> 'error' = 'bad_value', 'over 999 refused';
  r := public.display_set_stock(T, A, milk, -1); assert r ->> 'error' = 'bad_value', 'below 0 refused';
  r := public.display_set_stock(T, A, milk, 0); assert (r ->> 'ok')::boolean, 'down to 0';
  perform set_config('role', 'postgres', true); update public.household_info set value = 'not json' where id = milk; perform set_config('role', 'anon', true);
  r := public.display_set_stock(T, A, milk, 2); assert (r ->> 'ok')::boolean, 'bad old value still saves';
  perform set_config('role', 'postgres', true);
  assert (select value::jsonb ->> 'c' from public.household_info where id = milk) = 'other', 'bad old value → aisle other';
  perform set_config('role', 'anon', true);
  r := public.display_set_stock('wrong-token-0123456789abcdefghijklmnop', A, milk, 1); assert r ->> 'error' = 'not_paired', 'wrong token';

  perform set_config('role', 'postgres', true);
  update public.entitlements set plan = 'free' where user_id = A;
  perform set_config('role', 'anon', true);
  assert public.display_extra(T) ->> 'error' = 'not_premium', 'needs Premium';
  assert public.display_set_stock(T, A, milk, 1) ->> 'error' = 'not_premium', 'set needs Premium';
  raise notice 'display_pages_test: all passed';
end $t$;
rollback;
