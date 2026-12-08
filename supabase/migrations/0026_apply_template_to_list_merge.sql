-- apply_template_to_list (0021) always inserted every template item, even
-- one you already had by name — fine while it only ever ran on an empty
-- list, but now that a template can be applied to a list you've already
-- been building by hand, a plain append would duplicate anything that
-- overlaps ("Tent" from the template landing right next to the "Tent" you
-- already typed). Match by name instead (case/whitespace insensitive, no
-- fuzzier than that — "specific beats clever"): an existing item tops up
-- its quantity_needed rather than gaining a twin, and everything else about
-- it — category, notes, claims, status — stays exactly as you left it.
--
-- Return shape changes from a bare count to added/merged so the caller can
-- say what actually happened ("Added 5, topped up 2" rather than a number
-- that silently meant something different depending on overlap). Changing
-- the return type needs a drop first — create or replace can't do it.

drop function public.apply_template_to_list(uuid, uuid);

create function public.apply_template_to_list(
  p_list_id uuid,
  p_template_id uuid
) returns table(added integer, merged integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_sort integer;
  v_ti record;
  v_existing_id uuid;
  v_added integer := 0;
  v_merged integer := 0;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  -- Same accessibility rule as apply_template_to_trip: yours, or the
  -- platform's (null owner).
  select owner_user_id into v_owner from list_templates where id = p_template_id;
  if not found then raise exception 'template not found'; end if;
  if v_owner is not null and v_owner <> v_uid then
    raise exception 'template not accessible';
  end if;

  select coalesce(max(sort_order), 0) into v_sort from items where list_id = p_list_id;

  for v_ti in
    select * from template_items where template_id = p_template_id order by sort_order, id
  loop
    select id into v_existing_id
    from items
    where list_id = p_list_id and lower(trim(name)) = lower(trim(v_ti.name))
    limit 1;

    if v_existing_id is not null then
      update items
      set quantity_needed = quantity_needed + v_ti.quantity_needed
      where id = v_existing_id;
      v_merged := v_merged + 1;
    else
      v_sort := v_sort + 1;
      insert into items (
        list_id, name, category, quantity_needed, notes, pack_last, sort_order
      ) values (
        p_list_id, v_ti.name, v_ti.category, v_ti.quantity_needed, v_ti.notes,
        v_ti.pack_last, v_sort
      );
      v_added := v_added + 1;
    end if;
  end loop;

  update list_templates set fork_count = fork_count + 1 where id = p_template_id;

  return query select v_added, v_merged;
end;
$$;

grant execute on function public.apply_template_to_list(uuid, uuid) to authenticated;
