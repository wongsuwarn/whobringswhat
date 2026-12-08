-- Fix the Picnic starter template's "Sharp knife" note, which read too playful
-- ("For the melon nobody else can cut") and referenced a specific food item that
-- may not be on the list, against the documented brand voice (AGENTS.md, "Brand":
-- plain, warm, concrete, descriptive not prescriptive). Replace with a practical,
-- general-purpose description.
update template_items
set notes = 'For cutting bread and fruit'
where template_id = '11111111-0000-4000-a000-000000000004'
  and name = 'Sharp knife';
