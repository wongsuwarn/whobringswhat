-- Fix the Picnic starter template's "Bin bags" note, which read too much
-- like an instruction/scold ("Whatever you bring, you carry home") against
-- the documented brand voice (AGENTS.md, "Brand": descriptive, never
-- prescriptive). Captain-picked replacement copy, verbatim.
update template_items
set notes = 'For anything you don''t want left behind'
where template_id = '11111111-0000-4000-a000-000000000004'
  and name = 'Bin bags';
