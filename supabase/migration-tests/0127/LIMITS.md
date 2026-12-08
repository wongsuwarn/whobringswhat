# LIMITS: what migration 0127 v3.1 accepts, in plain words

Status: a draft, never run on a database. Each limit says: what it is, who can use it, how likely it is, what v3.1 does about it, what closing it would cost, why that is
not proposed, and how it is tested. "UNKNOWN" means the author could not see it from the repo.

## What v3.1 claims, and nothing more
"No table-reading statement in this function receives the code the caller sent. It is compared with the account's own stored value in PL/pgSQL (an expression the SQL executor evaluates, so the claim is about statements that read tables). This does not claim equal timing in every case (an early
exception for a mismatching code is faster than the full path), and the early exit is an oracle only about a value the caller already holds."
A precision: PL/pgSQL itself evaluates the two expressions that use the sent code (its normalisation, and one comparison with the stored value). Both have no FROM clause and read no
table, so no index can be involved. The two statements that read tables (the account's own row by user id; the trip by id and by the STORED code) have no sent code in them.
`static_check.py` parses the function and proves that; the plan inspection (TEST-PLAN.md section E) shows the shapes. Neither is a run against the live database.

## L1. Same-trip string restoration within 24 hours
- What: the remembered resolve is bound to the code STRING and the trip id, not to a "generation". If a trip's code is changed and then comes back as exactly the same string
  while the account's resolve is still under 24 hours old, that resolve works again. Ways: clear then mint, rotate then rotate, a manual edit.
- Who: only an account that resolved that very code through the throttle in the last 24 hours (it already held the code). A code the account never resolved does not work.
  Another trip holding the old string does not work (the trip id must match). Nobody gains a way to guess.
- How likely: a new code is one draw from 23 x 23 x 8 x 8 x 8 = 270,848 strings, so one draw gives back one particular old string with probability about 1 in 271,000. It needs a
  second change by the host inside the same 24 hours (a clear plus a mint, or two rotations). A host who resets the code k times in a day adds about k in 271,000. The pool is
  slightly smaller than 270,848 (codes in use are skipped), so the true figure is slightly higher: by how much is UNKNOWN (the number of live codes is not visible).
- What v3.1 does: nothing more than v3. It is stated, tested as a documented limit (T12v for clear then mint; T15 for rotate then the identical string forced back by hand, which also
  shows the 24-hour bound: an older resolve stays refused), and left in the header.
- Not generation-based revocation. What a generation column would cost: (1) a new column on `trips`, the busiest table (every page and every access check reads it; a column with a
  fixed default is a metadata change on PostgreSQL 11 and newer, but it still takes a brief exclusive lock that queues behind long transactions and holds up every query on `trips` while it
  waits); (2) rotate_invite_code, clear_invite_code and mint_invite_code must bump it (three more live functions replaced, six in all), or a trigger on `trips` (a new object on the hot table);
  (3) a fourth column on invite_code_attempts to store it, written by resolve and compared in the join; (4) the undo must drop a column from `trips`; (5) tests for each, none runnable here.
  It would not touch L2, L3 or L4, and a manual edit by the database owner would only be caught by the trigger variant.
- Why it is not proposed: the gain is closing a chance of about 1 in 271,000 per change (uniform-draw estimate), for an account that already held the code, inside 24 hours; the cost is a wider change to the
  busiest table and to three more live functions that cannot be tested here. The owner can decide otherwise; then it is a separate migration.
- A cheaper knob, not changed here: the 24-hour literal in step 1 of join_trip_via_code. Two hours would shrink L1 and L2 twelvefold; the price is that a join form left open for more than two
  hours must be reloaded (the reload resolves again, through the throttle). A behaviour choice for the owner.

## L2. In-flight joins can succeed after a rotation
- What: join_trip_via_code takes no lock on `trips`. It reads the trip at step 3 and writes the membership afterwards (inside join_trip_member_internal). If the host's rotation commits
  between those two moments, that one join still completes with the code that has just been replaced. A join that starts after the rotation has committed fails.
- Who: an account that resolved the old code in the last 24 hours and happens to submit at that moment. One join, then the remembered resolve no longer works (the code changed).
- How likely: needs the two to overlap within a very short span. Not measured. Whether the membership insert waits for the rotation (if `trip_members.trip_id` has a foreign key to
  `trips`, the insert may wait for it, which narrows the window further; UNKNOWN, not read here) is exactly what the manual race procedure records.
- What v3.1 does: documents it. Procedure: TEST-PLAN.md section D (two psql sessions, both orders, outcomes recorded; not an in-script test, because the outcome depends on a lock nobody has
  observed here and a blocked background worker would hang the runner). Acceptance: either the join committed first (serial order) or one join succeeded although the rotation had committed
  first; never a join without a resolve, never with a code the account did not resolve, never a second join after both ended.
- What closing it would cost: `for share` on the trip row in step 3, so a rotation waits for in-flight joins. That puts row locks on the hot table in the join path and makes a host's rotation wait;
  not tested; it would still not remove L1. Not proposed.
- Whether the host can see and remove the newcomer: UNKNOWN (not read in this job).

## L3. After authorisation, join_trip_member_internal's errors say something about THAT trip
- What: once step 3 passes, the caller is authorised for the one trip it resolved through the throttle (and the trip still has that code). From there, join_trip_member_internal answers: success;
  'that name is already taken' for a member id that is not a claimable name on that trip (already linked, a dependent, a guest with a device secret, or not on that trip); 'name is required' for an
  empty name; and, for someone already a member, it returns their existing row. So the caller can learn, for THAT trip only, who is already a member and whether a given name can be claimed.
- Who: an account that legitimately resolved the trip. No other trip is reachable (step 3 binds the trip id), and no unresolved account gets this far.
- Not new: 0074's join gave the same answers to anyone holding the right code. v3.1 narrows who can reach it (an account with a recent resolve for the current code). Whether member ids are
  already shown to a previewer (preview_trip_by_token was not read in this job): UNKNOWN.
- What v3.1 does: states it in the header and the pack; changes nothing in join_trip_member_internal (it is the shared body of the link join too, and not part of this migration).

## L4. No claim of equal timing
- What: the paths differ in work. A call with no recent resolve, or a code that differs from the stored one, ends after one query and an in-memory comparison. A call with the stored code goes on to a
  second query, and then to join_trip_member_internal. So the early exit is faster than the full path. Nothing here measures it; over a network it is far below the noise, but it is not zero.
- What a caller learns from the early exit: whether the code it sent equals the code it resolved (it already knows), and, from the second query, whether that trip still has that code (a rotation or a
  clear makes it fail; success or failure shows the same thing). Nothing about any other code and nothing about any other trip.
- What changed from v3: v3's single query could, if the planner derived `t.invite_code = <sent code>` from its two equalities, probe the code index on `trips` with ANY code a caller sent, hit or miss. v3.1
  probes `trips` only with the stored value, and only after the in-memory comparison matched. That is what the sentence at the top claims and what the plan inspection (P1-P5) and the static parse check.
- Tested: the INFO TIMING line in test_0127.sql is one local sample, not an assertion and not a claim.

## Carried over from v3 (not new, not changed)
- Many accounts: minting many free accounts still multiplies the guess rate (each account: 10 failures per 15 minutes, then per hour). Needs Supabase Auth settings (email confirmation, CAPTCHA,
  sign-up rate limits): UNKNOWN, the repo cannot show them.
- The anonymous preview_by_invite_code (name, dates, postcode) is unthrottled by design; a separate decision.
- join_trip_via_code charges no failure and is not rate limited; a failed join cannot teach a caller anything about a code it did not already resolve.
- Concurrency of the resolve path rests on the gate's `for update` row lock (0074 l.339), untouched; tests C1-C3 are designed, not run.
- One remembered trip per account; a form open for over 24 hours, or open when the code is rotated or when the migration is applied, gets 'invalid invite code' on submit and must be reloaded.
- Live state UNKNOWN: ACLs, FORCE ROW LEVEL SECURITY, CREATE on schema public (the pg_temp-last search path only helps if no untrusted role can create there), whether `supabase db push` runs a
  file as one transaction, and whether a sibling migration numbered 0127 exists.
