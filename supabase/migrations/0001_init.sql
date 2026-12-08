-- We Pack Together — initial schema
-- Core concept: trips (solo or group) contain lists of items that members
-- claim/assign/offer against, plus lightweight meal planning. See
-- /docs or project conversation history for the reasoning behind this shape.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type trip_member_role as enum ('owner', 'member');

create type list_kind as enum ('packing', 'shopping', 'charge', 'custom');

create type item_status as enum (
  'unclaimed',
  'claimed',
  'packed',
  'not_needed',
  'need_to_buy'
);

create type item_claim_kind as enum ('assigned', 'offer');

create type meal_slot as enum ('breakfast', 'lunch', 'dinner', 'snack');

-- ---------------------------------------------------------------------------
-- Trips
-- ---------------------------------------------------------------------------

create table trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text, -- free-text tag, e.g. "camping", "road trip"
  start_date date,
  end_date date,
  -- link-based access: anyone with the share token can view/edit without an
  -- account, matching how PackParty/PackTogether work. App layer resolves
  -- this token to a temporary trip_member; RLS trusts a verified session
  -- claim rather than the raw token (see policies below).
  share_token uuid not null default gen_random_uuid(),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table trip_subgroups (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  name text not null, -- e.g. "Simon & Sophie"
  created_at timestamptz not null default now()
);

create table trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  subgroup_id uuid references trip_subgroups (id) on delete set null,
  -- null when invited via link but not yet linked to an account
  user_id uuid references auth.users (id) on delete set null,
  display_name text not null,
  role trip_member_role not null default 'member',
  joined_at timestamptz not null default now(),
  unique (trip_id, user_id)
);

create index trip_members_trip_id_idx on trip_members (trip_id);
create index trip_members_user_id_idx on trip_members (user_id);

-- ---------------------------------------------------------------------------
-- List templates (private reuse in v1; public marketplace + voting in v1.5)
-- ---------------------------------------------------------------------------

create table list_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null, -- e.g. "Nadia's camping list"
  description text,
  -- null owner = official/starter template seeded by the platform
  owner_user_id uuid references auth.users (id) on delete set null,
  source_list_id uuid, -- the list this was saved from, if any (fk added below)
  visibility text not null default 'private', -- 'private' | 'public' (public unused until v1.5)
  fork_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table template_items (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references list_templates (id) on delete cascade,
  name text not null,
  category text,
  quantity_needed integer not null default 1,
  notes text
);

create index template_items_template_id_idx on template_items (template_id);

-- ---------------------------------------------------------------------------
-- Lists & items
-- ---------------------------------------------------------------------------

create table lists (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  name text not null, -- e.g. "Packing", "Shopping", "To charge"
  kind list_kind not null default 'custom',
  sort_order integer not null default 0,
  forked_from_template_id uuid references list_templates (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table list_templates
  add constraint list_templates_source_list_fk
  foreign key (source_list_id) references lists (id) on delete set null;

create index lists_trip_id_idx on lists (trip_id);

create table items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references lists (id) on delete cascade,
  name text not null,
  category text,
  quantity_needed integer not null default 1,
  notes text,
  status item_status not null default 'unclaimed',
  -- set when this item was generated from a meal's ingredient list
  meal_id uuid, -- fk added below, after meals is defined
  created_by uuid references trip_members (id) on delete set null,
  created_at timestamptz not null default now()
);

create index items_list_id_idx on items (list_id);

create table item_claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references items (id) on delete cascade,
  trip_member_id uuid not null references trip_members (id) on delete cascade,
  quantity_claimed integer not null default 1,
  kind item_claim_kind not null default 'assigned',
  created_at timestamptz not null default now()
);

create index item_claims_item_id_idx on item_claims (item_id);
create index item_claims_trip_member_id_idx on item_claims (trip_member_id);

-- ---------------------------------------------------------------------------
-- Meals (lightweight by default; ingredients are opt-in structured items)
-- ---------------------------------------------------------------------------

create table meals (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  day date,
  slot meal_slot,
  name text not null,
  assigned_to uuid references trip_members (id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

create index meals_trip_id_idx on meals (trip_id);

alter table items
  add constraint items_meal_fk
  foreign key (meal_id) references meals (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Dietary tags (opt-in, hidden in UI until at least one exists for a trip)
-- ---------------------------------------------------------------------------

create table dietary_tags (
  id uuid primary key default gen_random_uuid(),
  trip_member_id uuid not null references trip_members (id) on delete cascade,
  tag text not null -- free text, e.g. "vegetarian", "nut allergy"
);

create index dietary_tags_trip_member_id_idx on dietary_tags (trip_member_id);

-- ---------------------------------------------------------------------------
-- Row Level Security
--
-- MVP policy: a signed-in user can read/write a trip's data if they are a
-- trip_member linked to their auth.uid(). Anonymous, share-link-based access
-- (no account) is deferred to the auth-flow implementation pass — it needs a
-- server-side step that exchanges a share_token for a scoped session rather
-- than a client-trusted RLS check, since the anon key can otherwise read any
-- row matching a policy written against a client-supplied token.
-- ---------------------------------------------------------------------------

alter table trips enable row level security;
alter table trip_subgroups enable row level security;
alter table trip_members enable row level security;
alter table lists enable row level security;
alter table items enable row level security;
alter table item_claims enable row level security;
alter table meals enable row level security;
alter table dietary_tags enable row level security;
alter table list_templates enable row level security;
alter table template_items enable row level security;

create function is_trip_member(target_trip_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from trip_members
    where trip_id = target_trip_id
      and user_id = auth.uid()
  );
$$;

create policy "trip members can view their trip" on trips
  for select using (is_trip_member(id));

create policy "trip creator can insert trips" on trips
  for insert with check (created_by = auth.uid());

create policy "trip members can view subgroups" on trip_subgroups
  for select using (is_trip_member(trip_id));

create policy "trip members can manage subgroups" on trip_subgroups
  for all using (is_trip_member(trip_id));

create policy "trip members can view membership" on trip_members
  for select using (is_trip_member(trip_id));

create policy "trip members can view lists" on lists
  for select using (is_trip_member(trip_id));

create policy "trip members can manage lists" on lists
  for all using (is_trip_member(trip_id));

create policy "trip members can view items" on items
  for select using (
    is_trip_member((select trip_id from lists where lists.id = items.list_id))
  );

create policy "trip members can manage items" on items
  for all using (
    is_trip_member((select trip_id from lists where lists.id = items.list_id))
  );

create policy "trip members can view claims" on item_claims
  for select using (
    is_trip_member((
      select trip_id from lists
      join items on items.list_id = lists.id
      where items.id = item_claims.item_id
    ))
  );

create policy "trip members can manage claims" on item_claims
  for all using (
    is_trip_member((
      select trip_id from lists
      join items on items.list_id = lists.id
      where items.id = item_claims.item_id
    ))
  );

create policy "trip members can view meals" on meals
  for select using (is_trip_member(trip_id));

create policy "trip members can manage meals" on meals
  for all using (is_trip_member(trip_id));

create policy "trip members can view dietary tags" on dietary_tags
  for select using (
    is_trip_member((select trip_id from trip_members where trip_members.id = dietary_tags.trip_member_id))
  );

create policy "trip members can manage dietary tags" on dietary_tags
  for all using (
    is_trip_member((select trip_id from trip_members where trip_members.id = dietary_tags.trip_member_id))
  );

create policy "owners can view their templates" on list_templates
  for select using (owner_user_id = auth.uid() or owner_user_id is null);

create policy "owners can manage their templates" on list_templates
  for all using (owner_user_id = auth.uid());

create policy "anyone can view starter template items" on template_items
  for select using (
    exists (
      select 1 from list_templates
      where list_templates.id = template_items.template_id
        and (list_templates.owner_user_id = auth.uid() or list_templates.owner_user_id is null)
    )
  );

create policy "owners can manage their template items" on template_items
  for all using (
    exists (
      select 1 from list_templates
      where list_templates.id = template_items.template_id
        and list_templates.owner_user_id = auth.uid()
    )
  );
