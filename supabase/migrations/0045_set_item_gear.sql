-- Toggling is_gear (0042) needs its own RPC, same shape as set_pack_last —
-- missed in the original gear migration.

create function public.set_item_gear(
  p_item_id uuid,
  p_value boolean
) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  update items set is_gear = coalesce(p_value, false)
  where id = p_item_id
  returning * into v_item;

  return v_item;
end;
$$;

grant execute on function public.set_item_gear(uuid, boolean) to authenticated;
