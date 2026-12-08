-- ---------------------------------------------------------------------------
-- set_list_name — renaming a list has never been supported (0070's own
-- comment on set_list_scope said so plainly: "there is no update_list, no
-- rename_list"). Scope got its own RPC because scope is the thing people get
-- wrong first; naming never got the equivalent, and there's no reason a list
-- should be stuck with whatever name it was given at creation. Mirrors
-- set_list_scope's shape exactly: security definer, can_write_list() gate,
-- return the updated row.
-- ---------------------------------------------------------------------------

create function public.set_list_name(
  p_list_id uuid,
  p_name text
) returns lists
language plpgsql
security definer
set search_path = public
as $$
declare
  v_list lists;
  v_name text := trim(p_name);
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;
  if v_name = '' then raise exception 'a name is required'; end if;

  update lists set name = v_name
  where id = p_list_id returning * into v_list;

  if v_list.id is null then raise exception 'list not found'; end if;

  return v_list;
end;
$$;

grant execute on function public.set_list_name(uuid, text) to authenticated;
