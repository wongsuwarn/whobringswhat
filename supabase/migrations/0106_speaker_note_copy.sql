-- Fix the Picnic and Kids' party starter templates' speaker item notes, which
-- referenced "charge pile" — an internal/dev codebase name (component names like
-- ChargeableRow, comments in mine/page.tsx) not visible to users. The actual
-- user-facing section heading is "Plug in" (single-day) or "Plug in tonight"
-- (multi-day), never "charge pile". Replace with a plain, actionable description
-- that matches the brand voice (AGENTS.md: plain, warm, concrete, descriptive
-- not prescriptive).
update template_items
set notes = 'Charge it before bringing'
where template_id = '11111111-0000-4000-a000-000000000004'
  and name = 'Bluetooth speaker';

update template_items
set notes = 'Charge it before bringing'
where template_id = '11111111-0000-4000-a000-000000000006'
  and name = 'Speaker for the music';
