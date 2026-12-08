-- The one-time explainer banner teaching claim / offer / "needs someone" to
-- a first-time member. Account-scoped (not per-trip) — someone needs to see
-- it once ever, not once per trip they join — so it rides on account_profiles
-- (0069), the existing account-scoped home for exactly this kind of thing.
-- RPC-only write, same convention as set_my_preferred_name.

alter table account_profiles add column intro_seen_at timestamptz;

create function public.set_my_intro_seen()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  insert into account_profiles (user_id, intro_seen_at)
  values (v_uid, now())
  on conflict (user_id) do update
    set intro_seen_at = now();
end;
$$;

grant execute on function public.set_my_intro_seen() to authenticated;
