-- ---------------------------------------------------------------------------
-- Anchored discussion: letting a crew talk inside the trip.
--
-- Until now there was no way for one member to say anything to another
-- anywhere in the product. `items.notes` is the closest thing and it isn't
-- one: a single unattributed field, last-write-wins, with no history. So the
-- moment a plan needs a sentence rather than a structure — "is that the
-- 6-berth? we're 7 this year" — everyone leaves for the group chat, the
-- answer lands among two hundred unrelated messages, and it never comes back
-- to the item it was about. Next year nobody remembers.
--
-- 0036 (trip_asks) said, of asks: "Every ask is a structured, resolvable
-- object — never a message with replies — which is what keeps this packing
-- software and not a chat board." That reasoning is kept, not discarded.
-- What it correctly rejects is a CHAT ROOM: a free-scrolling feed that
-- competes with the group's existing WhatsApp thread and loses. What it
-- doesn't cover is that an ask has no way to answer "what time are you
-- leaving?" *before* it can be resolved — you resolve it or you leave.
--
-- The line this table holds: every message is ANCHORED to an object. It hangs
-- off an item, an ask, a meal, or the trip itself. Discussion attaches to the
-- structure rather than replacing it, which is the one thing a group chat
-- genuinely cannot do — and the only reason to build it here rather than
-- leave it to WhatsApp.
--
-- Anchoring is a nullable-FK triple with a check constraint rather than three
-- tables, and `thread_key` is the generated identity of a conversation
-- (coalescing to the literal 'trip' when nothing is anchored — a uuid's text
-- form can never collide with it). That key is what trip_thread_reads joins
-- on, so read state doesn't have to duplicate the anchor triple and
-- re-enforce "at most one" a second time.
--
-- Writes are RPC-only (enforced since 0027); see 0002 for the auth.uid()/ECC
-- reasoning. SELECT on messages is trip-wide, matching every other table.
-- SELECT on read state is deliberately NOT: your last_seen_at is nobody
-- else's business, so there are no read receipts to be had here.
-- ---------------------------------------------------------------------------

create table trip_messages (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  -- who said it; their messages go with them if they leave the trip, same as
  -- their asks do
  author_member_id uuid not null references trip_members (id) on delete cascade,
  body text not null,
  -- At most one anchor. All three null = a message about the trip itself.
  -- Each cascades: delete the tent and the argument about the tent goes too.
  item_id uuid references items (id) on delete cascade,
  ask_id uuid references trip_asks (id) on delete cascade,
  meal_id uuid references meals (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- The conversation this message belongs to. Generated rather than passed in
  -- so it can never disagree with the anchor columns.
  thread_key text generated always as (
    coalesce(item_id::text, ask_id::text, meal_id::text, 'trip')
  ) stored,
  constraint trip_messages_one_anchor check (
    (item_id is not null)::int
      + (ask_id is not null)::int
      + (meal_id is not null)::int <= 1
  ),
  -- Long enough for a real explanation, short enough that this stays a
  -- conversation about a thing and not a document.
  constraint trip_messages_body_len check (char_length(body) between 1 and 2000)
);

create index trip_messages_thread_idx
  on trip_messages (trip_id, thread_key, created_at);

alter table trip_messages enable row level security;

create policy "trip members can view messages" on trip_messages
  for select using (is_trip_member(trip_id));

-- ---------------------------------------------------------------------------
-- Read state — the first in this codebase. Every badge until now was derived
-- in memory from data already fetched (mineBadge, asksBadge), which works
-- because "still flat" and "still open" are facts about the world. "Have I
-- seen this?" isn't; it has to be stored.
--
-- Per THREAD, not per trip: a single trip-wide last_seen_at would mean opening
-- one item's thread silently marks every other conversation read.
-- ---------------------------------------------------------------------------

create table trip_thread_reads (
  trip_id uuid not null references trips (id) on delete cascade,
  trip_member_id uuid not null references trip_members (id) on delete cascade,
  thread_key text not null,
  last_seen_at timestamptz not null default now(),
  primary key (trip_member_id, thread_key)
);

alter table trip_thread_reads enable row level security;

-- Only your own. Whether someone has read your message is not a fact the app
-- offers anyone — no read receipts, deliberately.
create policy "members can view their own read state" on trip_thread_reads
  for select using (
    exists (
      select 1 from trip_members tm
      where tm.id = trip_thread_reads.trip_member_id
        and tm.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- post_message — author is the caller's own member row.
--
-- Gated on is_trip_member, NOT can_write_list. Other households' lists are
-- readable trip-wide precisely so the group can spot gaps; being able to see
-- a gap but not ask about it would defeat the point. A comment is not a write
-- to the list — it can't claim, assign, or change anything.
--
-- The anchor is re-checked against the trip here rather than trusted from the
-- client: without it a member of trip A could hang a message off trip B's
-- item and it would be readable by B's members.
-- ---------------------------------------------------------------------------

create or replace function public.post_message(
  p_trip_id uuid,
  p_body text,
  p_item_id uuid,
  p_ask_id uuid,
  p_meal_id uuid
) returns trip_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member_id uuid;
  v_anchor_trip uuid;
  v_body text := btrim(coalesce(p_body, ''));
  v_message trip_messages;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  select id into v_member_id from trip_members
    where trip_id = p_trip_id and user_id = v_uid;
  if v_member_id is null then raise exception 'not a trip member'; end if;

  if v_body = '' then raise exception 'say something first'; end if;

  if (p_item_id is not null)::int
     + (p_ask_id is not null)::int
     + (p_meal_id is not null)::int > 1 then
    raise exception 'a message hangs off one thing, not several';
  end if;

  -- Every anchor must belong to this trip.
  if p_item_id is not null then
    select l.trip_id into v_anchor_trip
      from items i join lists l on l.id = i.list_id
      where i.id = p_item_id;
  elsif p_ask_id is not null then
    select trip_id into v_anchor_trip from trip_asks where id = p_ask_id;
  elsif p_meal_id is not null then
    select trip_id into v_anchor_trip from meals where id = p_meal_id;
  end if;

  if (p_item_id is not null or p_ask_id is not null or p_meal_id is not null)
     and (v_anchor_trip is null or v_anchor_trip <> p_trip_id) then
    raise exception 'that is not on this trip';
  end if;

  insert into trip_messages (trip_id, author_member_id, body, item_id, ask_id, meal_id)
  values (p_trip_id, v_member_id, left(v_body, 2000), p_item_id, p_ask_id, p_meal_id)
  returning * into v_message;

  return v_message;
end;
$$;
grant execute on function public.post_message(uuid, text, uuid, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- delete_message — your own words only. There is deliberately no edit: a
-- message someone has already answered shouldn't be able to change underneath
-- the reply.
-- ---------------------------------------------------------------------------

create or replace function public.delete_message(p_message_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_author uuid;
  v_member_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select trip_id, author_member_id into v_trip_id, v_author
    from trip_messages where id = p_message_id;
  if v_trip_id is null then raise exception 'message not found'; end if;
  if not is_trip_member(v_trip_id) then raise exception 'not a trip member'; end if;

  select id into v_member_id from trip_members
    where trip_id = v_trip_id and user_id = v_uid;
  if v_member_id is null or v_member_id <> v_author then
    raise exception 'not your message';
  end if;

  delete from trip_messages where id = p_message_id;
end;
$$;
grant execute on function public.delete_message(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- mark_thread_read — idempotent; called when a viewer actually opens a thread
-- (the URL names it), never on a bare trip visit.
-- ---------------------------------------------------------------------------

create or replace function public.mark_thread_read(
  p_trip_id uuid,
  p_thread_key text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;
  if p_thread_key is null or p_thread_key = '' then return; end if;

  select id into v_member_id from trip_members
    where trip_id = p_trip_id and user_id = v_uid;
  if v_member_id is null then raise exception 'not a trip member'; end if;

  insert into trip_thread_reads (trip_id, trip_member_id, thread_key, last_seen_at)
  values (p_trip_id, v_member_id, p_thread_key, now())
  on conflict (trip_member_id, thread_key)
    do update set last_seen_at = now();
end;
$$;
grant execute on function public.mark_thread_read(uuid, text) to authenticated;
