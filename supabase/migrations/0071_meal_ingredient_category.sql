-- Ingredients added from a meal's "Needs" box landed with no category, so
-- they piled up under "Other" alongside anything else uncategorised — a
-- third bucket next to the trip's own Food category (see 0018's demo data)
-- and whatever category the shopping list already used. Same signature, so
-- create or replace is safe here (adding a parameter would need a drop
-- first, per AGENTS.md — this only changes the function body).
create or replace function public.add_meal_ingredients(
  p_meal_id uuid,
  p_list_id uuid,
  p_names text[]
) returns setof items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meal_trip uuid;
  v_list_trip uuid;
  v_name text;
  v_item items;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select trip_id into v_meal_trip from meals where id = p_meal_id;
  select trip_id into v_list_trip from lists where id = p_list_id;
  if v_meal_trip is null or v_list_trip is null or v_meal_trip <> v_list_trip then
    raise exception 'meal and list must belong to the same trip';
  end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  foreach v_name in array p_names loop
    if coalesce(trim(v_name), '') <> '' then
      insert into items (list_id, name, category, meal_id)
      values (p_list_id, trim(v_name), 'Food', p_meal_id)
      returning * into v_item;
      return next v_item;
    end if;
  end loop;
end;
$$;
