-- Hivora — Migration 046: add to kitchen stock from the kitchen display (0.107.0). NOT applied automatically: Luke types "Deploy" first.
--
-- Luke (1 Jan): an Add button on the display's "In the kitchen" card, with a text box, so stock can be added from the tablet.
--   display_add_stock(token, name, aisle, count) → { ok, id, merged }
-- Adds a household_info 'stock' row for the display's owner, shared in their circle like stock added in the app. If an item
-- with the same name (any case) is already there (own or shared), its count goes up instead, and its aisle is kept.
-- Same checks as the other display functions: a paired display, Premium. Reverse: drop function public.display_add_stock(text, text, text, int);

create or replace function public.display_add_stock(p_token text, p_name text, p_cat text, p_count int default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  f record; nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 80);
  cat text := case when p_cat in ('produce', 'dairy', 'bakery', 'meat', 'frozen', 'pantry', 'drinks', 'household', 'health', 'other') then p_cat else 'other' end;
  ex record; n int; aisle text; new_id uuid := gen_random_uuid();
begin
  select * into f from public.dm_display_for(p_token);
  if f.device_id is null then return jsonb_build_object('ok', false, 'error', 'not_paired'); end if;
  if not public.is_premium(f.owner_id) then return jsonb_build_object('ok', false, 'error', 'not_premium'); end if;
  if nm = '' then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
  if p_count is null or p_count < 1 or p_count > 999 then return jsonb_build_object('ok', false, 'error', 'bad_value'); end if;
  select h.user_id, h.id, h.value into ex from public.household_info h
   where h.deleted_at is null and h.category = 'stock' and lower(h.label) = lower(nm)
     and (h.user_id = f.owner_id or (f.cid is not null and h.circle_id = f.cid))
   order by h.updated_at desc limit 1;
  if found then
    begin n := coalesce((ex.value::jsonb ->> 'n')::int, 0); aisle := coalesce(nullif(left(ex.value::jsonb ->> 'c', 20), ''), cat);
    exception when others then n := 0; aisle := cat; end;
    update public.household_info set value = jsonb_build_object('n', least(999, n + p_count), 'c', aisle)::text, updated_at = now()
     where user_id = ex.user_id and id = ex.id;
    return jsonb_build_object('ok', true, 'id', ex.id, 'merged', true);
  end if;
  insert into public.household_info (user_id, id, category, label, value, circle_id)
  values (f.owner_id, new_id, 'stock', nm, jsonb_build_object('n', p_count, 'c', cat)::text, f.cid);
  return jsonb_build_object('ok', true, 'id', new_id, 'merged', false);
end;
$$;

revoke all on function public.display_add_stock(text, text, text, int) from public;
grant execute on function public.display_add_stock(text, text, text, int) to anon, authenticated;
