-- Captain decision (2026-08-02, adversarial UX audit F-04): the join card
-- and organizer invite copy both promise a look ("no account needed until
-- they do"), but an invitee following a share-token link only ever saw trip
-- name, dates and member names before the signup wall — never the actual
-- list. This gives an anonymous invitee a genuine read-only preview of list
-- content (items, categories, coverage/gaps) before creating an account,
-- while holding to every constraint AGENTS.md already puts on this surface:
-- a personal list stays completely invisible, packed status stays masked
-- (an anonymous viewer is never a claimant, so it's always masked), and a
-- dependent's real name stays masked the same way trip_members_visible does.
--
-- `preview_trip_by_token` (0101) and `resolve_member_invite_token` (0097)
-- already keep two independent copies of the same per-list gap_count math
-- (0101's own comment flags this) — rather than add a third and fourth copy
-- for item-level data, `list_preview_items` factors the item computation out
-- once and both RPCs call it.
--
-- Deliberately locked down from anon/authenticated below — it takes a bare
-- list id with no trip/token check of its own, so calling it directly would
-- let a caller who merely guessed or otherwise learned a list's uuid read
-- that list's items without ever holding the trip's share token. It only
-- needs to be callable from inside `preview_trip_by_token`/
-- `resolve_member_invite_token`, both `security definer`, which already run
-- as their owner — a nested call from within a security definer function is
-- checked against the owner's privileges, not the original (possibly anon)
-- caller's, so the owner's own retained rights are all this needs.
-- `revoke ... from public` alone does NOT suffice on this project: verified
-- live (`pg_proc.proacl`) that Supabase's `ALTER DEFAULT PRIVILEGES ... FOR
-- ROLE postgres IN SCHEMA public` grants EXECUTE on every new function
-- directly to `anon`/`authenticated`/`service_role` at creation time — a
-- separate, explicit per-role ACL entry, not access inherited through
-- PUBLIC — so a PUBLIC-only revoke left anon able to call this function
-- directly (confirmed: it worked before the fix below). The `lists`-join
-- guard is a second, independent layer regardless: even if this were ever
-- called some other way, a personal list's id still resolves to zero items.
create function public.list_preview_items(p_list_id uuid)
returns json
language sql
security definer
set search_path = public
stable
as $$
  with base as (
    select
      i.id,
      i.name,
      i.category,
      i.quantity_needed as needed,
      coalesce((
        select sum(c.quantity_claimed)::int
        from item_claims c
        where c.item_id = i.id and c.kind <> 'offer'
      ), 0) as committed,
      -- Same mask as items_visible (0081): 'packed' reads as 'claimed' to
      -- anyone who isn't the claimant. is_item_claimant checks
      -- `tm.user_id = auth.uid()`, which is always false for an anonymous
      -- caller, so this always masks here — called via is_item_claimant
      -- rather than hardcoded so this stays correct if a future caller
      -- isn't anonymous.
      case
        when i.status = 'packed' and not is_item_claimant(i.id) then 'claimed'
        else i.status::text
      end as status
    from items i
    join lists l on l.id = i.list_id and l.owner_member_id is null
    where i.list_id = p_list_id
  )
  select coalesce(json_agg(json_build_object(
    'id', b.id,
    'name', b.name,
    'category', b.category,
    'needed', b.needed,
    'committed', b.committed,
    'status', b.status,
    -- Derived from the MASKED status above, never the real one: deriving
    -- this from the real status would let needed/committed alone leak
    -- whether an item is actually packed (a packed-but-undercommitted item
    -- would show has_gap=false with committed < needed, a combination only
    -- a real 'packed' status can produce). Mirrors how the app's own
    -- itemHasGap() (src/lib/items.ts) is always called on items already
    -- read through items_visible's masking, never on the raw table.
    'has_gap', case
      when b.status = 'not_needed' then false
      when b.needed is null then b.committed = 0
      else b.needed > b.committed
    end
  ) order by b.category nulls last, b.name), '[]'::json)
  from base b;
$$;

revoke execute on function public.list_preview_items(uuid) from public, anon, authenticated;

-- Same signature as 0101 — body only. Adds `items` per list (via
-- list_preview_items above) and, matching resolve_member_invite_token's
-- existing rigor rather than this function's own older/narrower one (per
-- captain brief), now masks a dependent's display_name the same way
-- trip_members_visible/can_see_real_name do. This function never masked
-- it before — a real gap, not a deliberate choice; nothing about this
-- preview's dependent-name exposure was ever reasoned through until now.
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
            and i.status not in ('packed', 'not_needed')
            and (
              select case
                when i.quantity_needed is null then coalesce(sum(c.quantity_claimed), 0) = 0
                else i.quantity_needed > coalesce(sum(c.quantity_claimed), 0)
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

-- Same signature as 0097/0101 — body only. Adds `items` per list the same
-- way; this function already masked the dependent name correctly, so that
-- part is unchanged.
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
            and i.status not in ('packed', 'not_needed')
            and (
              select case
                when i.quantity_needed is null then coalesce(sum(c.quantity_claimed), 0) = 0
                else i.quantity_needed > coalesce(sum(c.quantity_claimed), 0)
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

-- `create or replace` preserves the existing grants (anon, authenticated
-- from 0008/0097) on both functions above — no re-grant needed.
