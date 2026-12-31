-- Hivora — Migration 044: kids' stars without the parent PIN (0.105.0). NOT applied automatically: Luke types "Deploy" first.
--
-- Luke (31 Dec): take the PIN off giving the kids stars on the kitchen display. Stars and job ticks from a paired display
-- (or the display signed in as the owner) no longer ask for the PIN. Money on the display still needs it: dm_pin_check and
-- the Money functions are unchanged. display_helpers / helpers_pin_status now also say star_pin: false, so the display
-- knows not to ask (an older database without this answers without star_pin, and the display keeps asking).
-- Same signatures as 033, so nothing else changes. Reverse with 044_stars_no_pin_ROLLBACK.sql.example (puts 033's back).

create or replace function public.display_give_star(p_token text, p_pin text, p_child uuid, p_name text, p_source text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f record;
begin
  select * into f from public.dm_display_for(p_token);
  if f.device_id is null then return jsonb_build_object('ok', false, 'error', 'not_paired'); end if;
  if not public.is_premium(f.owner_id) then return jsonb_build_object('ok', false, 'error', 'not_premium'); end if;
  return public.dm_give_star(f.owner_id, f.cid, p_child, p_name, p_source);   -- 044: no PIN (p_pin is ignored)
end;
$$;

create or replace function public.helpers_give_star_pin(p_pin text, p_child uuid, p_name text, p_source text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return jsonb_build_object('ok', false, 'error', 'not_signed_in'); end if;
  if not public.is_premium(uid) then return jsonb_build_object('ok', false, 'error', 'not_premium'); end if;
  return public.dm_give_star(uid, (select public.my_circle_id()), p_child, p_name, p_source);   -- 044: no PIN
end;
$$;

create or replace function public.display_helpers(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f record;
begin
  select * into f from public.dm_display_for(p_token);
  if f.device_id is null then return jsonb_build_object('ok', false, 'error', 'not_paired'); end if;
  if not public.is_premium(f.owner_id) then return jsonb_build_object('ok', false, 'error', 'not_premium'); end if;
  return jsonb_build_object('ok', true, 'kids', public.dm_helpers_for(f.owner_id, f.cid),
    'pin', exists (select 1 from public.display_money where owner_id = f.owner_id), 'star_pin', false, 'today', public.dm_uk_today());
end;
$$;

create or replace function public.helpers_pin_status() returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('ok', true, 'pin', exists (select 1 from public.display_money where owner_id = auth.uid()), 'star_pin', false)
$$;
