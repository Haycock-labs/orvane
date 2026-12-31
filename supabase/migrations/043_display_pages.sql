-- Hivora — Migration 043: kitchen display pages (0.104.0). NOT applied automatically: Luke types "Deploy" first.
--
-- The display's new Shopping & kitchen page shows Kitchen stock with − / + buttons, and the Calendar page shows meals for
-- the coming weeks. A paired display reads only through display_* functions, so this adds:
--   display_extra(token)                       → { ok, stock: [...], meals: [...] }  kitchen stock (own + shared) and planned
--                                                meals from yesterday to six weeks ahead (display_data keeps its 4 days)
--   display_set_stock(token, owner, id, count) → set one stock item's count (0–999); its aisle is kept
--   display_version(token)                     → now also changes when kitchen stock changes
-- Same rules as the chores the display can already tick: only this display's owner's rows, or rows shared in their
-- circle; Premium only. Nothing else changes. The app works without it (the pages say stock is coming).
-- Reverse with supabase/migrations/043_display_pages_ROLLBACK.sql.example.

create or replace function public.display_extra(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f record;
begin
  select * into f from public.dm_display_for(p_token);
  if f.device_id is null then return jsonb_build_object('ok', false, 'error', 'not_paired'); end if;
  if not public.is_premium(f.owner_id) then return jsonb_build_object('ok', false, 'error', 'not_premium'); end if;
  return jsonb_build_object('ok', true,
    'stock', coalesce((select jsonb_agg(jsonb_build_object('user_id', h.user_id, 'id', h.id, 'category', h.category, 'label', h.label, 'value', h.value,
                 'circle_id', h.circle_id, 'created_at', h.created_at, 'updated_at', h.updated_at) order by h.label)
               from public.household_info h
              where h.deleted_at is null and h.category = 'stock' and (h.user_id = f.owner_id or (f.cid is not null and h.circle_id = f.cid))), '[]'::jsonb),
    'meals', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'id', m.id, 'kind', m.kind, 'title', m.title, 'day', m.day, 'slot', m.slot,
                 'note', m.note, 'circle_id', m.circle_id, 'created_at', m.created_at, 'updated_at', m.updated_at))
               from public.meals m
              where m.deleted_at is null and m.kind = 'plan' and m.day between public.dm_uk_today() - 1 and public.dm_uk_today() + 42
                and (m.user_id = f.owner_id or (f.cid is not null and m.circle_id = f.cid))), '[]'::jsonb));
end;
$$;

create or replace function public.display_set_stock(p_token text, p_owner uuid, p_id uuid, p_count int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f record; n int; old text; aisle text := 'other';
begin
  select * into f from public.dm_display_for(p_token);
  if f.device_id is null then return jsonb_build_object('ok', false, 'error', 'not_paired'); end if;
  if not public.is_premium(f.owner_id) then return jsonb_build_object('ok', false, 'error', 'not_premium'); end if;
  if p_count is null or p_count < 0 or p_count > 999 then return jsonb_build_object('ok', false, 'error', 'bad_value'); end if;
  select value into old from public.household_info
   where user_id = p_owner and id = p_id and category = 'stock' and deleted_at is null
     and (user_id = f.owner_id or (f.cid is not null and circle_id = f.cid));
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  begin aisle := coalesce(nullif(left(old::jsonb ->> 'c', 20), ''), 'other'); exception when others then aisle := 'other'; end;
  update public.household_info set value = jsonb_build_object('n', p_count, 'c', aisle)::text, updated_at = now()
   where user_id = p_owner and id = p_id and category = 'stock' and deleted_at is null;
  get diagnostics n = row_count;
  return case when n = 1 then jsonb_build_object('ok', true) else jsonb_build_object('ok', false, 'error', 'not_found') end;
end;
$$;

-- As 033, plus kitchen stock in the household fingerprint.
create or replace function public.display_version(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f record; d public.display_devices; v text;
begin
  select * into f from public.dm_display_for(p_token);
  if f.device_id is null then return jsonb_build_object('ok', false, 'error', 'not_paired'); end if;
  if not public.is_premium(f.owner_id) then return jsonb_build_object('ok', false, 'error', 'not_premium'); end if;
  select * into d from public.display_devices where id = f.device_id;
  select concat_ws('|',
      (select max(synced_at) from public.household_info h where h.category in ('chore', 'stock') and (h.user_id = f.owner_id or (f.cid is not null and h.circle_id = f.cid))),
      (select max(synced_at) from public.appointments a where a.user_id = f.owner_id or (f.cid is not null and a.circle_id = f.cid)),
      (select max(synced_at) from public.reminders r where r.user_id = f.owner_id or (f.cid is not null and r.circle_id = f.cid)),
      (select max(synced_at) from public.shopping_items s where s.user_id = f.owner_id or (f.cid is not null and s.circle_id = f.cid)),
      (select max(synced_at) from public.meals m where m.user_id = f.owner_id or (f.cid is not null and m.circle_id = f.cid)),
      (select max(synced_at) from public.helpers x where x.user_id = f.owner_id or (f.cid is not null and x.circle_id = f.cid)),
      coalesce(f.cid::text, '-'), d.name, d.night_start, d.night_end, current_date)
    into v;
  return jsonb_build_object('ok', true, 'v', md5(v));
end;
$$;

revoke all on function public.display_extra(text), public.display_set_stock(text, uuid, uuid, int) from public;
grant execute on function public.display_extra(text), public.display_set_stock(text, uuid, uuid, int) to anon, authenticated;
