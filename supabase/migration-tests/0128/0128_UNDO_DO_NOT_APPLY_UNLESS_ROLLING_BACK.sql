-- UNDO for 0128 (DRAFT; NOT APPLIED; DO NOT APPLY UNLESS ROLLING BACK, and only when Simon says so).
-- Restores preview_by_invite_code(text) to the repo's latest definition, byte for byte: 0074 l.294-310 (no later migration redefines
-- it; static_check.py proves that and proves the text below equals it). The only text difference from the repo: 0074 says
-- `create function`, here it is `create or replace function`, because the function already exists. Then removes the catalog comment
-- 0128 added (the function had none before). The grant needs no undo: 0128 only re-stated 0074 l.312 and widened nothing.
-- WARNING: applying this RE-OPENS the leak: the anonymous preview returns `postcode` again, to anyone holding the public anon key.
-- Run it in one transaction (psql -1). It changes no table and no data.

create or replace function public.preview_by_invite_code(p_code text)
returns json
language sql
security definer
set search_path = public
stable
as $$
  select json_build_object(
    'name', t.name,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'date_precision', t.date_precision,
    'postcode', t.postcode
  )
  from trips t
  where t.invite_code = upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
$$;

comment on function public.preview_by_invite_code(text) is null;
