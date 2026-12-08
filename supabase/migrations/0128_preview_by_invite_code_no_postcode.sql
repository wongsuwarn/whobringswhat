-- 0128: preview_by_invite_code stops returning `postcode` to anonymous callers.
-- (Who Brings What; option F in qa/wbw-block2/OPTIONS.md; drafted 13 Nov 2026 by job W3.)
-- STATUS: DRAFT. NOT APPLIED by anyone, anywhere. Not tested against a database (the author had no Postgres). Not in the repo.
--
-- THE HOLE. 0074 l.285-310 made preview_by_invite_code(p_code text) return json with name, start_date, end_date, date_precision AND
-- postcode ("for a trusted SERVER-SIDE caller only", for a forecast on the preview page that was never built), and granted it to
-- anon and authenticated (0074 l.312), with no throttle (0074 l.289-293). The app drops the postcode in TypeScript
-- (src/lib/data/trips.ts l.1394-1399), but that boundary does not protect the function itself: anyone holding the public anon key
-- can call the RPC directly, signed out, and read the postcode of every valid code they find. A postcode is a precise place
-- ("a point you drive to", AGENTS.md l.2231-2234; 0061 l.1-5 keeps it out of the other anon preview for the same reason).
--
-- NOTHING USES IT. Repo-wide search at main 240a30b (static_check.py section 2, saved in STATIC-CHECK.txt): the RPC is called from one
-- place, previewTripByCode (src/lib/data/trips.ts l.1384-1400), whose only caller is src/app/join/page.tsx l.87; that function copies
-- four fields and never reads row.postcode (l.1393 only types it as optional). JoinCodeCard.tsx uses name and the dates only. No other
-- page, component, unit test, e2e spec, script, workflow or SQL function names the RPC or reads a postcode from it. (A search of the
-- repo cannot see unmerged branches, previews of them, or other holders of the anon key: see RISKS.)
--
-- THE CHANGE. One `create or replace function` on one LIVE function, same signature preview_by_invite_code(p_code text) returns json:
--  * the json has exactly the keys name, start_date, end_date, date_precision (same names, same value types) and NO postcode.
--  * same lookup: trips.invite_code = upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g')). An unknown code still returns
--    null (a language sql function that finds no row returns null), exactly as today.
--  * same language sql, security definer, stable. search_path: `public` becomes `public, pg_temp` (pg_temp LAST: the same hardening
--    0127 gives its three functions; the function reads only public.trips, so behaviour does not change). Nothing else changes.
--  * grants unchanged: create or replace keeps the function's ACL. The `grant execute` below only re-states 0074 l.312 (anon and
--    authenticated), so the file proves itself and repairs a lost grant; it widens nothing. PUBLIC's default execute is neither
--    added nor removed.
--  * the function gets a catalog comment (`comment on function`); it had none. The code comment in 0074 l.285-293 ("postcode is
--    returned here for a trusted SERVER-SIDE caller") is history in an applied migration and cannot be edited: this header and the
--    catalog comment supersede it.
--
-- WHAT THIS DOES NOT FIX (say so).
--  * It does NOT close the existence oracle. The preview still tells any anonymous caller whether a code exists (an object, or null),
--    unthrottled, and still returns the trip's NAME and DATES for every valid code. Someone walking the ~271,000 codes (2 letters +
--    3 digits, 0086) still finds every valid code and reads its name and dates; they just no longer get the postcode. Closing the
--    oracle is BLOCK 2 (qa/wbw-block2/OPTIONS.md: per-client throttle, edge rate limit, host approval, sign in first). This migration
--    removes the most sensitive field from what a walker learns, nothing more.
--  * A trip name can itself be revealing; unchanged.
--  * Other functions that read trips.postcode are not examined or changed here (test_0128.sql prints an INFO list of the anon-callable
--    security definer functions that mention postcode, for a human to look at).
--
-- RISKS.
--  * A typo in the replaced function breaks the signed-out join page for everyone with a code (previewTripByCode throws on an RPC
--    error). Mitigation: the function text equals 0074's except the intended lines (static_check.py prints the exact diff and proves
--    it); apply in a quiet minute; the undo file is ready; run the after-apply checks below.
--  * Any caller that expects `postcode` from this RPC gets no such key. In the repo: none. UNKNOWN to the author: unmerged branches
--    (their previews use the LIVE database), open PR #269 (wpt-localdb, not reviewed), other clients using the anon key. A future
--    forecast-on-preview feature needs another route (for example a security definer function that returns only a forecast, or a
--    server-only caller with the service role); it must not bring the postcode back through this RPC.
--  * Live drift is UNKNOWN: the repo cannot show whether the live function is exactly 0074's text, who owns it, or what its ACL is.
--    The migration replaces the text wholesale and keeps the ACL. Before applying, Simon can look: select pg_get_functiondef(
--    'public.preview_by_invite_code(text)'::regprocedure), proacl from pg_proc where oid = 'public.preview_by_invite_code(text)'::regprocedure;
--  * create or replace takes a brief lock on the one function; calls already running finish on the old definition. No table is
--    locked or touched. No data changes.
--  * NOT ADDITIVE-ONLY IN THE STRICT SENSE: one `create or replace function` on a LIVE function, signature unchanged (AGENTS.md
--    Migrations l.369-371: the hazard is a changed argument list, which creates an overload; the list is unchanged, so this replaces).
--    No drops, no data changes, no type changes; the only new object is a comment. Same justified exception as 0127; say so on
--    Simon's card.
--
-- HOW TO APPLY (Simon only, or a bot with his explicit go; no one has done it). INDEPENDENT OF 0127: this file names none of 0127's
-- objects and 0127 never names preview_by_invite_code (static_check.py section 6), so either order works.
-- MIGRATION NUMBER (AGENTS.md "Migrations", l.373-381): the repo's latest is 0126 (main 240a30b). Before applying, run
--   supabase migration list --db-url "postgresql://postgres:$(grep SUPABASE_DB_PASSWORD .env.local | cut -d= -f2)@db.<project-ref>.supabase.co:5432/postgres"
-- and take the next free number if the linked project already has a 0128 from a sibling branch. Also: if 0128 is applied BEFORE 0127
-- exists on main, the Supabase CLI may refuse to push 0127 later (a local file numbered below the latest applied one; its way round
-- is --include-all): so apply 0127 first, or renumber one of the two. (CLI behaviour is from the author's memory, not verified.)
-- Steps: put this file in a branch of the app repo as supabase/migrations/0128_preview_by_invite_code_no_postcode.sql, open a PR,
-- Simon merges, then apply with AGENTS.md's command
--   supabase db push --password "$(grep SUPABASE_DB_PASSWORD .env.local | cut -d= -f2)"
-- No app deploy is needed (nothing in the app reads the postcode). Afterwards check, in the SQL editor:
--   select public.preview_by_invite_code('<a real code>');                    -- expect exactly 4 keys, no postcode
--   select public.preview_by_invite_code('ZZ000');                            -- expect null (use a code that does not exist)
--   select proacl from pg_proc where oid = 'public.preview_by_invite_code(text)'::regprocedure;  -- anon and authenticated still listed
-- and once from outside, with the public anon key, POST /rest/v1/rpc/preview_by_invite_code {"p_code": "<a real code>"}: 4 keys.
-- Then land the comment-only TypeScript note (TS-NOTE.md), AFTER this is live, not before. Undo:
-- 0128_UNDO_DO_NOT_APPLY_UNLESS_ROLLING_BACK.sql (only if Simon says so; it re-opens the postcode leak).

create or replace function public.preview_by_invite_code(p_code text)
returns json
language sql
security definer
set search_path = public, pg_temp
stable
as $$
  select json_build_object(
    'name', t.name,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'date_precision', t.date_precision
  )
  from trips t
  where t.invite_code = upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
$$;

grant execute on function public.preview_by_invite_code(text) to anon, authenticated;

comment on function public.preview_by_invite_code(text) is
  'Anonymous preview of a trip for a short invite code. Returns json with exactly name, start_date, end_date and date_precision for the trip that has this code (spaces, hyphens and letter case are ignored), or null for an unknown code. It never returns the postcode or any other field: do not add any. (0128)';
