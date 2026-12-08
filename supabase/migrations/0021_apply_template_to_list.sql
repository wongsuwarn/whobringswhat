-- Fill the list you're already looking at from a template.
--
-- 0020 seeded starter templates, but the only way to reach one was
-- /lists/new — and create_trip (0002) gives every new trip a "Packing" list,
-- so a fresh solo trip has exactly one list and the Lists tab redirects
-- straight into it. A new user therefore never passes a screen that offers a
-- template: they land on an empty "Packing" and the starter lists may as well
-- not exist. apply_template_to_trip can't help, because it always makes a
-- *new* list — offering it from inside an empty list would answer "fill this"
-- by navigating you somewhere else.
--
-- So: the same fork, appended into an existing list. Appended rather than
-- replacing because this is also the honest primitive for "add the camping
-- basics to what I've already got", and a function that silently deleted
-- someone's items would be a much worse thing to get wrong.

create or replace function public.apply_template_to_list(
  p_list_id uuid,
  p_template_id uuid
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_sort integer;
  v_count integer;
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

  insert into items (
    list_id, name, category, quantity_needed, notes, pack_last, sort_order
  )
  select
    p_list_id, t.name, t.category, t.quantity_needed, t.notes, t.pack_last,
    v_sort + row_number() over (order by t.sort_order, t.id)
  from template_items t
  where t.template_id = p_template_id;

  get diagnostics v_count = row_count;

  update list_templates set fork_count = fork_count + 1 where id = p_template_id;

  return v_count;
end;
$$;

grant execute on function public.apply_template_to_list(uuid, uuid) to authenticated;
