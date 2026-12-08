-- add_my_gear (0048) didn't specify times_brought on insert, so it silently
-- took person_gear's column default of 1 — correct for the packing-flow
-- insert in set_item_status (the first insert there really is "brought
-- once"), wrong for a manual add, which claims a trip that never happened.
-- The on-conflict branch is untouched: a manual "add" against gear that's
-- already been packed for real must not reset its count back down.

create or replace function public.add_my_gear(
  p_name text,
  p_category text default null
) returns person_gear
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key uuid;
  v_name text;
  v_row person_gear;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  v_key := my_person_key();
  if v_key is null then
    raise exception 'add a trip first — gear needs somewhere to belong';
  end if;

  v_name := trim(coalesce(p_name, ''));
  if v_name = '' then raise exception 'name is required'; end if;

  insert into person_gear (person_key, name, name_key, category, times_brought)
  values (v_key, v_name, lower(v_name), nullif(trim(coalesce(p_category, '')), ''), 0)
  on conflict (person_key, name_key) do update
    set category = coalesce(excluded.category, person_gear.category),
        last_seen_at = now()
  returning * into v_row;

  return v_row;
end;
$$;
