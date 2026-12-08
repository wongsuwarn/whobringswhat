-- Captain decision (2026-08-02, adversarial UX audit F-12): an item needing
-- 4 with only 2 committed could be marked "packed" by its claimant, after
-- which the other 2 (nobody's bringing them) silently vanished from the gap
-- count, the "Needs someone" filter and the share digest — the old rule "a
-- packed or skipped item is never a gap no matter what the claim math says"
-- (AGENTS.md, "Claims carry quantities") was right for a quantity-1 item but
-- wrong once a partial commitment is involved. New rule: an item stays a gap
-- while committed < needed, even once marked packed. A fully-committed item
-- marked packed is unaffected — it still closes as before. An unset-quantity
-- item is unaffected too — packing implies claiming, so a packed unset item
-- always has committed >= 1 and was never reachable by the old "packed is
-- never a gap" shortcut in the first place.
--
-- `itemHasGap` (src/lib/items.ts) is the source of truth; this migration
-- brings its two duplicated anon-readable SQL copies back in sync, per
-- AGENTS.md's standing warning that a change to this math "has to chase down
-- these copies too, not just itemHasGap." `ops_activation_funnel`'s "first
-- gap closed" stage is the third copy AGENTS.md names, but its own math
-- (`committed >= quantity_needed`, i.e. `isFullyCovered`) never looked at
-- `status` to begin with — a partial-but-packed item already didn't count as
-- "closed" there, so it needs no change and isn't touched by this migration.
--
-- Rebased on top of an in-flight sibling migration (not yet in this branch's
-- tree, already live on the shared project as version 0113,
-- "invitee_item_preview") that redefined both functions below to add a
-- `list_preview_items(l.id)` items array and a `list_preview_items` helper
-- function of its own. That helper's own `has_gap` field needs no matching
-- fix: it derives status from `items_visible`-style masking (packed always
-- reads as claimed to an anonymous, non-claimant preview caller — see its
-- own header comment), so its `needed > committed` check already lands on
-- the same answer as the fix below with no packed/not-packed branch to get
-- wrong. Only the two functions' own `gap_count` — computed straight off the
-- raw, unmasked `items.status` — carried the old exclusion and needs it.
-- This migration's bodies are otherwise identical to that sibling's, so
-- replaying 0001..0114 in order on a fresh database lands on the same final
-- state as applying this on top of what's live today (AGENTS.md's
-- concurrent-migration-numbering note).

create or replace function public.preview_trip_by_token(p_token uuid)
returns json
language sql
security definer
set search_path = public
stable
as $$
  select json_build_object(
    'id', t.id,
    'name', t.name,
    'type', t.type,
    'kind', t.kind,
    'location', t.location,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'start_time', t.start_time,
    'date_precision', t.date_precision,
    'members', coalesce((
      select json_agg(json_build_object(
        'id', m.id,
        'display_name', case
          when m.is_dependent and m.anonymize_name and not can_see_real_name(m.id)
            then left(m.display_name, 1) || '.'
          else m.display_name
        end,
        'linked', m.user_id is not null,
        'is_dependent', m.is_dependent,
        'subgroup_name', sg.name,
        'avatar_color', m.avatar_color
      ) order by m.joined_at)
      from trip_members m
      left join trip_subgroups sg on sg.id = m.subgroup_id
      where m.trip_id = t.id
    ), '[]'::json),
    'lists', coalesce((
      select json_agg(json_build_object(
        'id', l.id,
        'name', l.name,
        'gap_count', (
          select count(*)
          from items i
          where i.list_id = l.id
            and i.status <> 'not_needed'
            and (
              select case
                when i.quantity_needed is null
                  then i.status <> 'packed' and coalesce(sum(c.quantity_claimed), 0) = 0
                else coalesce(sum(c.quantity_claimed), 0) < i.quantity_needed
              end
              from item_claims c
              where c.item_id = i.id and c.kind <> 'offer'
            )
        ),
        'items', list_preview_items(l.id)
      ) order by l.sort_order)
      from lists l
      where l.trip_id = t.id
        and l.owner_member_id is null
    ), '[]'::json)
  )
  from trips t
  where t.share_token = p_token;
$$;

create or replace function public.resolve_member_invite_token(p_token uuid)
returns json
language sql
security definer
set search_path = public
stable
as $$
  select json_build_object(
    'id', t.id,
    'name', t.name,
    'type', t.type,
    'kind', t.kind,
    'location', t.location,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'start_time', t.start_time,
    'date_precision', t.date_precision,
    'members', coalesce((
      select json_agg(json_build_object(
        'id', m2.id,
        'display_name', case
          when m2.is_dependent and m2.anonymize_name and not can_see_real_name(m2.id)
            then left(m2.display_name, 1) || '.'
          else m2.display_name
        end,
        'linked', m2.user_id is not null,
        'is_dependent', m2.is_dependent,
        'subgroup_name', sg.name,
        'avatar_color', m2.avatar_color
      ) order by m2.joined_at)
      from trip_members m2
      left join trip_subgroups sg on sg.id = m2.subgroup_id
      where m2.trip_id = t.id
    ), '[]'::json),
    'lists', coalesce((
      select json_agg(json_build_object(
        'id', l.id,
        'name', l.name,
        'gap_count', (
          select count(*)
          from items i
          where i.list_id = l.id
            and i.status <> 'not_needed'
            and (
              select case
                when i.quantity_needed is null
                  then i.status <> 'packed' and coalesce(sum(c.quantity_claimed), 0) = 0
                else coalesce(sum(c.quantity_claimed), 0) < i.quantity_needed
              end
              from item_claims c
              where c.item_id = i.id and c.kind <> 'offer'
            )
        ),
        'items', list_preview_items(l.id)
      ) order by l.sort_order)
      from lists l
      where l.trip_id = t.id
        and l.owner_member_id is null
    ), '[]'::json),
    'preselect_member_id', m.id,
    'preselect_name', m.display_name,
    'already_joined', m.user_id is not null
  )
  from trip_members m
  join trips t on t.id = m.trip_id
  where m.invite_token = p_token;
$$;

-- `create or replace` preserves the existing grants (anon, authenticated) —
-- no re-grant needed, same as 0101's own note here.
