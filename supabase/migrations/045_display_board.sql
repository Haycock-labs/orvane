-- Hivora — Migration 045: a message board on the kitchen display (0.106.0). NOT applied automatically: Luke types "Deploy" first.
-- Apply BEFORE merging the app change: the app shares the message with your partner, which the database refuses until this is in.
--
-- A message ("Good luck at school Sam ❤️") is a household_info row with category 'board' (label = the message, up to 80
-- characters). It is shared with a partner like notes and chores, so either of you can change or clear it.
--   household_info policies   040's rules with 'board' added to the shared kinds (nothing else changes)
--   display_extra(token)      043's, plus 'board': the household's messages, newest first (the display shows the newest)
--   display_version(token)    043's, with 'board' in the household fingerprint, so a new message shows within seconds
-- Reverse with supabase/migrations/045_display_board_ROLLBACK.sql.example (040's policies, 043's functions).

-- household_info: 040's rules + 'board' shared like notes
drop policy if exists household_info_select on public.household_info;
drop policy if exists household_info_insert on public.household_info;
drop policy if exists household_info_update on public.household_info;
create policy household_info_select on public.household_info for select to authenticated
  using (user_id = auth.uid() or (circle_id is not null and circle_id = (select public.my_circle_id())
         and (category in ('note', 'date', 'chore', 'income', 'stock', 'board') or (category = 'amount' and public.dm_bill_shared(label, circle_id))
              or (category in ('spend', 'balance') and public.dm_shares_money(user_id, circle_id)))));
create policy household_info_insert on public.household_info for insert to authenticated
  with check (user_id = auth.uid() and (circle_id is null or (circle_id = (select public.my_circle_id())
         and (category in ('note', 'date', 'chore', 'income', 'stock', 'board') or (category = 'amount' and public.dm_bill_shared(label, circle_id))
              or (category in ('spend', 'balance') and public.dm_shares_money(user_id, circle_id))))));
create policy household_info_update on public.household_info for update to authenticated
  using (user_id = auth.uid() or (circle_id is not null and circle_id = (select public.my_circle_id())
         and (category in ('note', 'date', 'chore', 'income', 'stock', 'board') or (category = 'amount' and public.dm_bill_shared(label, circle_id))
              or (category in ('spend', 'balance') and public.dm_shares_money(user_id, circle_id)))))
  with check (
    (user_id = auth.uid() and (circle_id is null or (circle_id = (select public.my_circle_id())
         and (category in ('note', 'date', 'chore', 'income', 'stock', 'board') or (category = 'amount' and public.dm_bill_shared(label, circle_id))
              or (category in ('spend', 'balance') and public.dm_shares_money(user_id, circle_id))))))
    or (circle_id is not null and circle_id = (select public.my_circle_id())
         and (category in ('note', 'date', 'chore', 'income', 'stock', 'board') or (category = 'amount' and public.dm_bill_shared(label, circle_id))
              or (category in ('spend', 'balance') and public.dm_shares_money(user_id, circle_id))))
  );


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
    'board', coalesce((select jsonb_agg(jsonb_build_object('user_id', h.user_id, 'id', h.id, 'label', h.label, 'updated_at', h.updated_at) order by h.updated_at desc)
               from public.household_info h
              where h.deleted_at is null and h.category = 'board' and (h.user_id = f.owner_id or (f.cid is not null and h.circle_id = f.cid))), '[]'::jsonb),
    'meals', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'id', m.id, 'kind', m.kind, 'title', m.title, 'day', m.day, 'slot', m.slot,
                 'note', m.note, 'circle_id', m.circle_id, 'created_at', m.created_at, 'updated_at', m.updated_at))
               from public.meals m
              where m.deleted_at is null and m.kind = 'plan' and m.day between public.dm_uk_today() - 1 and public.dm_uk_today() + 42
                and (m.user_id = f.owner_id or (f.cid is not null and m.circle_id = f.cid))), '[]'::jsonb));
end;
$$;

create or replace function public.display_version(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f record; d public.display_devices; v text;
begin
  select * into f from public.dm_display_for(p_token);
  if f.device_id is null then return jsonb_build_object('ok', false, 'error', 'not_paired'); end if;
  if not public.is_premium(f.owner_id) then return jsonb_build_object('ok', false, 'error', 'not_premium'); end if;
  select * into d from public.display_devices where id = f.device_id;
  select concat_ws('|',
      (select max(synced_at) from public.household_info h where h.category in ('chore', 'stock', 'board') and (h.user_id = f.owner_id or (f.cid is not null and h.circle_id = f.cid))),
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
