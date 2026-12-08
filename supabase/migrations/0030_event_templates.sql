-- Starter templates for events.
--
-- The three from 0020 (camping, beach, baby) are trip lists; offering them on a
-- picnic is the same vocabulary bleed progressive disclosure exists to prevent.
-- So templates gain `applies_to`: 'trip', 'event', or null for the rare list
-- that genuinely fits both. The existing three become 'trip'; the three seeded
-- here are 'event'. getTemplates filters the starter set by the kind you're in.
--
-- Same conventions as 0020: fixed ids so re-running is a no-op, quantities left
-- at 1 (how many depends on who's coming), notes only where the item alone
-- doesn't carry the lesson, pack_last on what genuinely can't leave the fridge
-- early.

alter table list_templates
  add column applies_to text check (applies_to in ('trip', 'event'));

-- The 0020 three are trips.
update list_templates
set applies_to = 'trip'
where id in (
  '11111111-0000-4000-a000-000000000001',
  '11111111-0000-4000-a000-000000000002',
  '11111111-0000-4000-a000-000000000003'
);

insert into list_templates (id, name, description, owner_user_id, applies_to)
values
  ('11111111-0000-4000-a000-000000000004', 'Picnic',
   'The rug, the cool bag, and the frisbee nobody remembers until they wish they had it.',
   null, 'event'),
  ('11111111-0000-4000-a000-000000000005', 'Barbecue / cook-out',
   'Fire, food and the tongs — everything a garden full of households needs to feed itself.',
   null, 'event'),
  ('11111111-0000-4000-a000-000000000006', 'Kids'' party',
   'Cake, candles and the spare set of clothes for when someone wears the squash.',
   null, 'event')
on conflict (id) do nothing;

insert into template_items (
  template_id, sort_order, name, category, notes, pack_last
)
select '11111111-0000-4000-a000-000000000004'::uuid, *
from (values
  (1,  'Picnic blanket',        'Comfort',   null, false),
  (2,  'Camping chairs',        'Comfort',   'For anyone who can''t get up off the ground again', false),
  (3,  'Cool bag',              'Food',      null, false),
  (4,  'Ice packs',             'Food',      'Straight from the freezer as you go', true),
  (5,  'Cold drinks',           'Food',      null, false),
  (6,  'Flask of tea',          'Food',      null, false),
  (7,  'Reusable cups',         'Food',      null, false),
  (8,  'Plates',                'Food',      null, false),
  (9,  'Cutlery',               'Food',      null, false),
  (10, 'Sharp knife',           'Food',      'For the melon nobody else can cut', false),
  (11, 'Bottle opener',         'Food',      null, false),
  (12, 'Kitchen roll',          'Food',      null, false),
  (13, 'Bin bags',              'Tidy',      'For anything you don''t want left behind', false),
  (14, 'Wet wipes',             'Tidy',      null, false),
  (15, 'Sun cream',             'Comfort',   'High factor, and more than you think', false),
  (16, 'Frisbee or football',   'Fun',       null, false),
  (17, 'Bluetooth speaker',     'Fun',       'Charged — see the charge pile', false)
) as t(sort_order, name, category, notes, pack_last)
where not exists (
  select 1 from template_items
  where template_id = '11111111-0000-4000-a000-000000000004'
);

insert into template_items (
  template_id, sort_order, name, category, notes, pack_last
)
select '11111111-0000-4000-a000-000000000005'::uuid, *
from (values
  (1,  'Barbecue',              'Fire',      'Or check whose garden already has one', false),
  (2,  'Charcoal',              'Fire',      null, false),
  (3,  'Firelighters',          'Fire',      null, false),
  (4,  'Long matches or lighter','Fire',     'Two lighters is never enough', false),
  (5,  'Tongs and a flipper',   'Fire',      null, false),
  (6,  'The meat',              'Food',      'Out of the fridge last, into the cool bag', true),
  (7,  'Something for the veggies','Food',    'Ask first — one forgotten every time', false),
  (8,  'Buns and rolls',        'Food',      null, false),
  (9,  'Sauces',                'Food',      null, false),
  (10, 'Cool bag',              'Food',      null, false),
  (11, 'Ice packs',             'Food',      'Straight from the freezer as you go', true),
  (12, 'Cold drinks',           'Food',      null, false),
  (13, 'Plates',                'Food',      null, false),
  (14, 'Cutlery',               'Food',      null, false),
  (15, 'Cups',                  'Food',      null, false),
  (16, 'Kitchen roll',          'Food',      null, false),
  (17, 'Foil',                  'Food',      null, false),
  (18, 'Bin bags',              'Tidy',      null, false),
  (19, 'Camping chairs',        'Comfort',   null, false)
) as t(sort_order, name, category, notes, pack_last)
where not exists (
  select 1 from template_items
  where template_id = '11111111-0000-4000-a000-000000000005'
);

insert into template_items (
  template_id, sort_order, name, category, notes, pack_last
)
select '11111111-0000-4000-a000-000000000006'::uuid, *
from (values
  (1,  'The cake',              'The moment', 'Out of the fridge last', true),
  (2,  'Candles and a lighter', 'The moment', null, false),
  (3,  'Paper plates',          'Table',      null, false),
  (4,  'Cups',                  'Table',      null, false),
  (5,  'Napkins',               'Table',      null, false),
  (6,  'Tablecloth',            'Table',      'The wipe-clean kind', false),
  (7,  'Squash and drinks',     'Food',       null, false),
  (8,  'Party food',            'Food',       null, false),
  (9,  'Balloons',              'Decoration', null, false),
  (10, 'Banner or bunting',     'Decoration', null, false),
  (11, 'Party bags',            'Send-off',   null, false),
  (12, 'A game or two',         'Fun',        'Pass-the-parcel, musical statues', false),
  (13, 'Speaker for the music', 'Fun',        'Charged — see the charge pile', false),
  (14, 'Wet wipes',             'Tidy',       null, false),
  (15, 'Bin bags',              'Tidy',       null, false),
  (16, 'Plasters',              'Just in case','Someone always goes over on the grass', false),
  (17, 'Spare kids'' clothes',  'Just in case','For whoever wears the squash', false)
) as t(sort_order, name, category, notes, pack_last)
where not exists (
  select 1 from template_items
  where template_id = '11111111-0000-4000-a000-000000000006'
);
