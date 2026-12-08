-- 0042 minted person_key only for trip_members rows created from that point
-- on (create_trip_with_owner, add_trip_member, join_trip_via_token) — every
-- row that already existed was left with person_key = null and nothing ever
-- backfilled it. In practice this meant every real account in the database
-- had person_key null on every trip_members row, so the new "My Gear" page
-- (0048) refused everyone with "add a trip first" regardless of how many
-- trips they actually had.
--
-- Two passes, mirroring add_trip_member's own rule (mint fresh for a
-- name-only row, reuse per-account for a linked one):
--   1. Account-linked rows: one key per user_id, reusing an existing key
--      from any other row of theirs if they already have one (via
--      mint_or_reuse_person_key), so this stays correct even if some of
--      their rows already got a key some other way.
--   2. Name-only rows (no account yet): mint fresh per row, same as a
--      freshly-added named member.
-- Dependents are excluded from both — they never get a person_key by
-- design (they don't pack their own bag).

do $$
declare
  v_user_id uuid;
  v_key uuid;
begin
  for v_user_id in
    select distinct user_id from trip_members
    where user_id is not null and person_key is null and not is_dependent
  loop
    v_key := mint_or_reuse_person_key(v_user_id);
    update trip_members set person_key = v_key
    where user_id = v_user_id and person_key is null and not is_dependent;
  end loop;
end $$;

update trip_members
set person_key = gen_random_uuid()
where user_id is null and person_key is null and not is_dependent;
