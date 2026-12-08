-- Starter templates: the three lists most trips begin from.
--
-- 0001 anticipated these ("null owner = official/starter template seeded by
-- the platform") and the RLS policies already read them — `owners can view
-- their templates` passes on `owner_user_id is null`, and
-- apply_template_to_trip's accessibility check is `v_owner is not null and
-- v_owner <> v_uid`, so a null-owner template is applicable by anyone. All
-- that was missing was the rows. Note the mechanism is the null owner, not
-- `visibility` — that column stays 'private' because nothing reads it yet
-- (0001: "public unused until v1.5") and setting it would imply a
-- marketplace listing that doesn't exist.
--
-- Seeded with fixed ids so re-running is a no-op and so a template keeps one
-- identity across environments (lists.forked_from_template_id points at it).

-- ---------------------------------------------------------------------------
-- First: templates have to be able to hold an order.
-- ---------------------------------------------------------------------------

-- template_items never had a sort_order, so apply_template_to_trip inserted
-- every item with the items.sort_order default of 0 and the list came out in
-- whatever order Postgres happened to return — invisible while templates were
-- only ever forked from a list the user had just built by hand, but a curated
-- 24-item starter list arriving shuffled is the whole value gone. Templates
-- carry the order now, in both directions.
alter table template_items add column sort_order integer not null default 0;

-- Existing templates have no meaningful order to recover — items were saved
-- unordered. Name order at least makes them stable and scannable rather than
-- arbitrary per query.
update template_items ti
set sort_order = ordered.rn
from (
  select id, row_number() over (partition by template_id order by name, id) as rn
  from template_items
) as ordered
where ti.id = ordered.id;

create or replace function public.save_list_as_template(
  p_list_id uuid,
  p_name text,
  p_description text
) returns list_templates
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_template list_templates;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member((select trip_id from lists where id = p_list_id)) then
    raise exception 'not authorized';
  end if;

  insert into list_templates (name, description, owner_user_id, source_list_id)
  values (p_name, p_description, v_uid, p_list_id)
  returning * into v_template;

  insert into template_items (
    template_id, name, category, quantity_needed, notes, pack_last, sort_order
  )
  select v_template.id, name, category, quantity_needed, notes, pack_last,
         sort_order
  from items where list_id = p_list_id;

  return v_template;
end;
$$;

grant execute on function public.save_list_as_template(uuid, text, text) to authenticated;

-- Unchanged from 0014 but for the two ordering lines at the end.
create or replace function public.apply_template_to_trip(
  p_trip_id uuid,
  p_template_id uuid,
  p_list_name text,
  p_subgroup_id uuid default null
) returns lists
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_list lists;
  v_sort int;
  v_owner uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  if p_subgroup_id is not null
     and not exists (
       select 1 from trip_members
       where trip_id = p_trip_id and user_id = v_uid and subgroup_id = p_subgroup_id
     )
     and not (
       exists (
         select 1 from trip_members
         where trip_id = p_trip_id and user_id = v_uid and role = 'owner'
       )
       and not subgroup_has_joined_member(p_subgroup_id)
     )
  then
    raise exception 'not a member of that subgroup';
  end if;

  select owner_user_id into v_owner from list_templates where id = p_template_id;
  if v_owner is not null and v_owner <> v_uid then
    raise exception 'template not accessible';
  end if;

  select coalesce(max(sort_order), -1) + 1 into v_sort from lists where trip_id = p_trip_id;

  insert into lists (trip_id, name, kind, sort_order, forked_from_template_id, subgroup_id)
  values (
    p_trip_id,
    coalesce(p_list_name, (select name from list_templates where id = p_template_id)),
    'custom',
    v_sort,
    p_template_id,
    p_subgroup_id
  )
  returning * into v_list;

  insert into items (
    list_id, name, category, quantity_needed, notes, pack_last, sort_order
  )
  select v_list.id, name, category, quantity_needed, notes, pack_last, sort_order
  from template_items where template_id = p_template_id
  order by sort_order, id;

  update list_templates set fork_count = fork_count + 1 where id = p_template_id;

  return v_list;
end;
$$;

grant execute on function public.apply_template_to_trip(uuid, uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The templates themselves.
--
-- Written the way someone who has actually forgotten these things writes
-- them: notes only where the item alone doesn't carry the lesson, and
-- pack_last on the handful that genuinely cannot go in the bag the night
-- before. Quantities stay at 1 — how many sleeping bags depends on who's
-- coming, and a template guessing 4 is a template you have to correct.
-- ---------------------------------------------------------------------------

insert into list_templates (id, name, description, owner_user_id)
values
  ('11111111-0000-4000-a000-000000000001', 'Camping essentials',
   'Tent, stove, and the things people always assume someone else is bringing.',
   null),
  ('11111111-0000-4000-a000-000000000002', 'Beach holiday',
   'Sun, sand and shade — the kit that makes a beach day work for a group.',
   null),
  ('11111111-0000-4000-a000-000000000003', 'Baby & toddler',
   'Everything a small person needs, including the one thing you can''t pack until you leave.',
   null)
on conflict (id) do nothing;

insert into template_items (
  template_id, sort_order, name, category, notes, pack_last
)
select '11111111-0000-4000-a000-000000000001'::uuid, *
from (values
  (1,  'Tent',                 'Camp',       null, false),
  (2,  'Groundsheet',          'Camp',       null, false),
  (3,  'Spare tent pegs',      'Camp',       'The ones in the bag are always bent', false),
  (4,  'Mallet',               'Camp',       null, false),
  (5,  'Camping chairs',       'Camp',       null, false),
  (6,  'Head torches',         'Camp',       null, false),
  (7,  'Lantern',              'Camp',       null, false),
  (8,  'First aid kit',        'Camp',       null, false),
  (9,  'Bin bags',             'Camp',       null, false),
  (10, 'Sleeping bags',        'Sleeping',   null, false),
  (11, 'Sleeping mats',        'Sleeping',   null, false),
  (12, 'Pillows',              'Sleeping',   null, false),
  (13, 'Camping stove',        'Kitchen',    null, false),
  (14, 'Gas canister',         'Kitchen',    'Check it isn''t half empty from last time', false),
  (15, 'Matches and a lighter','Kitchen',    'Two lighters is never enough', false),
  (16, 'Pans',                 'Kitchen',    null, false),
  (17, 'Plates and bowls',     'Kitchen',    null, false),
  (18, 'Cutlery',              'Kitchen',    null, false),
  (19, 'Mugs',                 'Kitchen',    null, false),
  (20, 'Washing-up kit',       'Kitchen',    'Bowl, sponge, a squirt of liquid', false),
  (21, 'Tea towels',           'Kitchen',    null, false),
  (22, 'Cool box',             'Kitchen',    null, false),
  (23, 'Ice packs',            'Kitchen',    'Straight from the freezer as you go', true),
  (24, 'Toilet roll',          'Toiletries', null, false),
  (25, 'Towels',               'Toiletries', null, false),
  (26, 'Cards or a game',      'Fun',        'For the evening it rains', false)
) as t(sort_order, name, category, notes, pack_last)
where not exists (
  select 1 from template_items
  where template_id = '11111111-0000-4000-a000-000000000001'
);

insert into template_items (
  template_id, sort_order, name, category, notes, pack_last
)
select '11111111-0000-4000-a000-000000000002'::uuid, *
from (values
  (1,  'Swimwear',               'Clothing',   null, false),
  (2,  'Sun hat',                'Clothing',   null, false),
  (3,  'Flip flops',             'Clothing',   null, false),
  (4,  'Cover-up or sarong',     'Clothing',   null, false),
  (5,  'Something warm for the evening', 'Clothing', 'It turns cold the moment the sun goes', false),
  (6,  'Beach towels',           'Beach',      null, false),
  (7,  'Beach mat or blanket',   'Beach',      null, false),
  (8,  'Parasol or pop-up shade','Beach',      null, false),
  (9,  'Windbreak',              'Beach',      null, false),
  (10, 'Bucket and spade',       'Beach',      null, false),
  (11, 'Sun cream',              'Toiletries', 'High factor, and more than you think', false),
  (12, 'After-sun',              'Toiletries', null, false),
  (13, 'Lip balm with SPF',      'Toiletries', null, false),
  (14, 'Insect repellent',       'Toiletries', null, false),
  (15, 'Plasters',               'Toiletries', 'New sandals, every time', false),
  (16, 'Cool bag',               'Kitchen',    null, false),
  (17, 'Water bottles',          'Kitchen',    null, false),
  (18, 'Ice packs',              'Kitchen',    'Straight from the freezer as you go', true),
  (19, 'Sunglasses',             'Fun',        null, false),
  (20, 'Book',                   'Fun',        null, false),
  (21, 'Snorkel and mask',       'Fun',        null, false),
  (22, 'Beach games',            'Fun',        'Bat and ball, frisbee, something', false)
) as t(sort_order, name, category, notes, pack_last)
where not exists (
  select 1 from template_items
  where template_id = '11111111-0000-4000-a000-000000000002'
);

insert into template_items (
  template_id, sort_order, name, category, notes, pack_last
)
select '11111111-0000-4000-a000-000000000003'::uuid, *
from (values
  (1,  'Nappies',                'Nappies',      'Count the days, then add a day', false),
  (2,  'Wipes',                  'Nappies',      null, false),
  (3,  'Nappy sacks',            'Nappies',      null, false),
  (4,  'Changing mat',           'Nappies',      null, false),
  (5,  'Nappy cream',            'Nappies',      null, false),
  (6,  'Bottles',                'Feeding',      null, false),
  (7,  'Formula or milk',        'Feeding',      null, true),
  (8,  'Steriliser bags',        'Feeding',      null, false),
  (9,  'Bibs',                   'Feeding',      null, false),
  (10, 'Weaning spoons',         'Feeding',      null, false),
  (11, 'Snacks and pouches',     'Feeding',      'More than the journey needs', false),
  (12, 'Travel cot',             'Sleeping',     null, false),
  (13, 'Cot sheets',             'Sleeping',     null, false),
  (14, 'Baby sleeping bag',      'Sleeping',     null, false),
  (15, 'Blackout blind',         'Sleeping',     'Light mornings undo everything', false),
  (16, 'Comforter',              'Sleeping',     'The one they can''t sleep without — grab it last', true),
  (17, 'Spare outfits',          'Clothing',     'However many you packed, one more', false),
  (18, 'Sun hat',                'Clothing',     null, false),
  (19, 'Pram suit or waterproof','Clothing',     null, false),
  (20, 'Pram or buggy',          'Out and about',null, false),
  (21, 'Pram rain cover',        'Out and about',null, false),
  (22, 'Baby carrier',           'Out and about',null, false),
  (23, 'Baby monitor',           'Out and about',null, false),
  (24, 'Calpol',                 'Health',       null, false),
  (25, 'Thermometer',            'Health',       null, false)
) as t(sort_order, name, category, notes, pack_last)
where not exists (
  select 1 from template_items
  where template_id = '11111111-0000-4000-a000-000000000003'
);
