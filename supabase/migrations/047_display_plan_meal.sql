-- Hivora — Migration 047: plan meals from the kitchen display (0.110.0). NOT applied automatically: Luke types "Deploy" first.
--
-- Luke (1 Jan): "let us plan meals on the kiosk too". On the display's Meals page, tap a breakfast / lunch / tea box to
-- set what's on, change it or clear it.
--   display_plan_meal(token, day, slot, title, note) → { ok, id, action: 'added' | 'changed' | 'cleared' | 'none' }
-- One meal per box, like the phone's planner: if the box already has a meal (own or shared) it's changed; an empty title
-- clears it (soft delete, like the app). New meals belong to the display's owner and are shared in their circle, like
-- meals added in the app. Days from yesterday to six weeks ahead (what the display shows).
-- Same checks as the other display functions: a paired display, Premium.
-- Reverse: drop function public.display_plan_meal(text, date, text, text, text);

create or replace function public.display_plan_meal(p_token text, p_day date, p_slot text, p_title text, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  f record; ex record; new_id uuid := gen_random_uuid();
  t text := left(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), 80);
  nt text := left(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), 200);
begin
  select * into f from public.dm_display_for(p_token);
  if f.device_id is null then return jsonb_build_object('ok', false, 'error', 'not_paired'); end if;
  if not public.is_premium(f.owner_id) then return jsonb_build_object('ok', false, 'error', 'not_premium'); end if;
  if p_slot is null or p_slot not in ('breakfast', 'lunch', 'dinner') then return jsonb_build_object('ok', false, 'error', 'bad_slot'); end if;
  if p_day is null or p_day < current_date - 1 or p_day > current_date + 42 then return jsonb_build_object('ok', false, 'error', 'bad_day'); end if;
  select m.user_id, m.id into ex from public.meals m
   where m.deleted_at is null and m.kind = 'plan' and m.day = p_day and m.slot = p_slot
     and (m.user_id = f.owner_id or (f.cid is not null and m.circle_id = f.cid))
   order by m.updated_at desc limit 1;
  if found then
    if t = '' then
      update public.meals set deleted_at = now(), updated_at = now(), synced_at = clock_timestamp() where user_id = ex.user_id and id = ex.id;
      return jsonb_build_object('ok', true, 'id', ex.id, 'action', 'cleared');
    end if;
    update public.meals set title = t, note = nt, recipe_id = null, updated_at = now(), synced_at = clock_timestamp() where user_id = ex.user_id and id = ex.id;
    return jsonb_build_object('ok', true, 'id', ex.id, 'action', 'changed');
  end if;
  if t = '' then return jsonb_build_object('ok', true, 'action', 'none'); end if;
  insert into public.meals (user_id, id, kind, title, day, slot, note, circle_id)
  values (f.owner_id, new_id, 'plan', t, p_day, p_slot, nt, f.cid);
  return jsonb_build_object('ok', true, 'id', new_id, 'action', 'added');
end;
$$;

revoke all on function public.display_plan_meal(text, date, text, text, text) from public;
grant execute on function public.display_plan_meal(text, date, text, text, text) to anon, authenticated;
