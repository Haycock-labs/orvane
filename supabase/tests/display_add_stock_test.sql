-- Add kitchen stock from the display (migration 046). Run on a SCRATCH database after ALL migrations (one transaction, rolled back).
\set ON_ERROR_STOP 1
begin;
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'amy@example.com'), ('bbbbbbbb-0000-4000-8000-00000000000b', 'ben@example.com'),
  ('cccccccc-0000-4000-8000-00000000000c', 'cat@example.com') on conflict do nothing;
insert into public.entitlements (user_id, plan, status, source) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'premium', 'active', 'manual')
  on conflict (user_id) do update set plan = 'premium', status = 'active', source = 'manual', current_period_end = null;
do $t$
declare
  A uuid := 'aaaaaaaa-0000-4000-8000-00000000000a'; B uuid := 'bbbbbbbb-0000-4000-8000-00000000000b'; C uuid := 'cccccccc-0000-4000-8000-00000000000c';
  cid uuid; T text := 'display-secret-token-0123456789abcdefABCDEF'; code text; r jsonb; v jsonb;
begin
  insert into public.circles (created_by) values (A) returning id into cid;
  insert into public.circle_members (circle_id, user_id) values (cid, A), (cid, B);
  insert into public.household_info (user_id, id, category, label, value, circle_id) values
    (B, '00000000-0000-4000-8000-0000000046b1', 'stock', 'Baked beans', '{"n":1,"c":"pantry"}', cid),
    (C, '00000000-0000-4000-8000-0000000046c1', 'stock', 'Milk', '{"n":5,"c":"dairy"}', null);
  perform set_config('role', 'anon', true);
  assert public.display_add_stock(T, 'Milk', 'dairy', 1) ->> 'error' = 'not_paired', 'unpaired refused';
  code := public.display_pair_start(T) ->> 'code';
  perform set_config('role', 'authenticated', true); perform set_config('request.jwt.claim.sub', A::text, true);
  assert (public.display_pair_approve(code) ->> 'ok')::boolean, 'paired';
  perform set_config('role', 'anon', true);

  r := public.display_add_stock(T, '  Milk  ', 'dairy', 2);
  assert (r ->> 'ok')::boolean and not (r ->> 'merged')::boolean, 'new item added (another family''s Milk not merged): ' || r::text;
  perform set_config('role', 'postgres', true);
  select jsonb_build_object('u', user_id, 'l', label, 'v', value::jsonb, 'c', circle_id) into v from public.household_info where id = (r ->> 'id')::uuid and user_id = A;
  assert v ->> 'l' = 'Milk' and (v -> 'v') = '{"n":2,"c":"dairy"}'::jsonb and (v ->> 'c')::uuid = cid, 'owner''s, tidy name, count, aisle, shared: ' || v::text;
  perform set_config('role', 'anon', true);
  r := public.display_add_stock(T, 'baked BEANS', 'other', 3);
  assert (r ->> 'merged')::boolean, 'same name (partner''s shared) → count goes up';
  perform set_config('role', 'postgres', true);
  assert (select value::jsonb from public.household_info where id = '00000000-0000-4000-8000-0000000046b1') = '{"n":4,"c":"pantry"}'::jsonb, '1 + 3 = 4, aisle kept';
  perform set_config('role', 'anon', true);
  assert public.display_add_stock(T, 'Weird', 'nonsense', 1) ->> 'ok' = 'true', 'unknown aisle → other';
  assert public.display_add_stock(T, '   ', 'other', 1) ->> 'error' = 'empty', 'empty refused';
  assert public.display_add_stock(T, 'Bread', 'bakery', 0) ->> 'error' = 'bad_value', '0 refused';
  assert public.display_add_stock(T, 'Bread', 'bakery', 1000) ->> 'error' = 'bad_value', '1000 refused';
  assert jsonb_array_length(public.display_extra(T) -> 'stock') = 3, 'display sees Milk, Baked beans, Weird';
  perform set_config('role', 'postgres', true); update public.entitlements set plan = 'free' where user_id = A; perform set_config('role', 'anon', true);
  assert public.display_add_stock(T, 'Bread', 'bakery', 1) ->> 'error' = 'not_premium', 'Premium only';
  raise notice 'display_add_stock_test: all passed';
end $t$;
rollback;
