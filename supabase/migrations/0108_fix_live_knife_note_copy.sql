-- 0102 fixed the Picnic starter template's "Sharp knife" note (too playful,
-- referenced a specific food item that may not be on the list) but only
-- updated `template_items` — the curated template row. It never touched
-- `items` rows already materialized from that template onto a live
-- trip/event before the fix landed, so any such trip still shows the old
-- copy (captain-reported on the real Memorial Park, Chingford Picnic event).
-- Match on the exact old text, not item name, so this only touches rows
-- that genuinely still carry the stale note.
update items
set notes = 'For cutting bread and fruit'
where notes = 'For the melon nobody else can cut';
